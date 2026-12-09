-- フェーズ2: セキュリティ徹底強化マイグレーション (Security Hardening v2)
-- 対象: Supabase (PostgreSQL)
--
-- 主な修正内容:
--   1. [CRITICAL-1] join_pair の試行ログが例外ロールバックで消滅する欠陥を修正（失敗時に JSONB { ok: false, error } を返却して試行履歴を確実に永続化 + advisory lock による並列TOCTOU防止 + コードハッシュ単位の分散総当たり制限 + generate_invite_code の剰余バイアス除去）
--   2. [CRITICAL-2] 再連携（relink）悪用による未公開回答の盗み見・Google連携済みアカウント/課金者乗っ取りを防止（Google連携済み対象・有効課金対象・当日未公開回答あり状態での再連携を禁止 + 24時間5回発行/30日2回完了の上限）
--   3. [CRITICAL-2B] 招待コードのワンタイム化（2人目参加時・ペア解除時に即座に失効＆ローテーション）＋ 元パートナーの回答履歴が残るペアへの第三者参加禁止 ＋ 回答参照/公開判定を現在の pair_members のみに厳格化
--   4. [CRITICAL-3] AIレポート生成クォータ回避（退会時の ON DELETE CASCADE による履歴消滅・別ペア量産による課金者未記録）を完全防止（user_id を ON DELETE SET NULL 化、payer_user_id / subscription_key_hash を記録し全軸でアトミック上限判定）
--   5. [HIGH-1] RevenueCat Webhook の同時到着競合を防ぐアトミック単調更新 RPC（upsert_user_subscription_monotonic）および Edge Function 向け DB 永続レート制御（action_rate_limits / check_and_record_rate_limit）を新設
--   6. [HIGH-2] pair_ai_reports の RLS を強化し、個人の別れ振り返りレポート（breakup_reflection）を作成者本人以外（パートナー含む）から完全秘匿
--   7. [HIGH-3] get_or_create_daily_set / get_or_create_past_daily_set でクライアント渡しのプール絞り込みを無効化（サーバー権威プールのみ使用）＋ get_past_question_history の配列長/未来日上限を追加
--   8. [HIGH-4] 不要な pairs / pair_members 直接 SELECT 権限を剥奪、today_in_pair_tz の他ペア参照遮断、create_pair / regenerate_invite_code へのレート制限追加、delete_my_account での個人振り返りレポート削除

-- ============================================================================
-- 1. 汎用永続レート制限テーブル ＆ ヘルパー（RPC ＆ Edge Function 共通）
-- ============================================================================

create table if not exists public.action_rate_limits (
  id bigint generated always as identity primary key,
  scope text not null,
  rate_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_action_rate_limits_scope_key_time
  on public.action_rate_limits (scope, rate_key, created_at desc);

create index if not exists idx_action_rate_limits_created_at
  on public.action_rate_limits (created_at);

alter table public.action_rate_limits enable row level security;
revoke all on table public.action_rate_limits from public, anon, authenticated;

-- 内部/service_role 専用: アトミックにレート制限を判定・記録（true = 許可、false = 超過）
create or replace function public.check_and_record_rate_limit(
  p_scope text,
  p_rate_key text,
  p_window_seconds int,
  p_max_hits int
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text := left(trim(coalesce(p_scope, '')), 64);
  v_key text := left(trim(coalesce(p_rate_key, '')), 128);
  v_window int := greatest(1, least(coalesce(p_window_seconds, 60), 86400 * 30));
  v_max int := greatest(1, least(coalesce(p_max_hits, 1), 100000));
  v_recent int := 0;
begin
  if v_scope = '' or v_key = '' then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('rl:' || v_scope || ':' || v_key)
  );

  select count(*)
    into v_recent
  from public.action_rate_limits
  where scope = v_scope
    and rate_key = v_key
    and created_at > now() - pg_catalog.make_interval(secs => v_window);

  if v_recent >= v_max then
    return false;
  end if;

  insert into public.action_rate_limits (scope, rate_key)
  values (v_scope, v_key);

  return true;
end;
$$;

revoke all on function public.check_and_record_rate_limit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.check_and_record_rate_limit(text, text, int, int) to service_role;

-- ============================================================================
-- 2. [CRITICAL-1] 剰余バイアスのない招待コード生成 ＆ pair_join_attempts 強化
-- ============================================================================

create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_len constant int := 31; -- 31 * 8 = 248（248未満のみ採用する棄却サンプリングで完全一様分布）
  v_bytes bytea;
  v_byte int;
  v_code text := '';
  v_idx int;
begin
  while pg_catalog.char_length(v_code) < 8 loop
    v_bytes := extensions.gen_random_bytes(16);
    for v_idx in 0..15 loop
      v_byte := pg_catalog.get_byte(v_bytes, v_idx);
      if v_byte < 248 then
        v_code := v_code || pg_catalog.substr(v_chars, (v_byte % v_len) + 1, 1);
        exit when pg_catalog.char_length(v_code) >= 8;
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;

revoke all on function public.generate_invite_code() from public, anon, authenticated;

alter table public.pair_join_attempts
  add column if not exists code_hash text;

create index if not exists idx_pair_join_attempts_code_hash_time
  on public.pair_join_attempts (code_hash, attempted_at desc)
  where code_hash is not null;

-- ============================================================================
-- 3. [HIGH-4] 不要な直接テーブル SELECT 権限の剥奪 ＆ today_in_pair_tz 厳格化
-- ============================================================================

drop policy if exists "pairs_select_member" on public.pairs;
drop policy if exists "pair_members_select_member" on public.pair_members;

revoke all on table public.pairs from public, anon, authenticated;
revoke all on table public.pair_members from public, anon, authenticated;

-- 内部トリガー関数への不要な実行権限を念のため剥奪
do $$
begin
  if to_regprocedure('public.touch_extra_questions_updated_at()') is not null then
    execute 'revoke all on function public.touch_extra_questions_updated_at() from public, anon, authenticated';
  end if;
end $$;

-- 他ペア UUID 指定によるタイムゾーン推測を防止（所属メンバーのみペアTZを参照）
create or replace function public.today_in_pair_tz(p_pair_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (
    now() at time zone public.sanitize_timezone(
      (
        select p.timezone
        from public.pairs p
        where p.id = p_pair_id
          and public.is_pair_member(p_pair_id)
      ),
      'Asia/Tokyo'
    )
  )::date;
$$;

revoke all on function public.today_in_pair_tz(uuid) from public, anon;
grant execute on function public.today_in_pair_tz(uuid) to authenticated;

-- ============================================================================
-- 4. [CRITICAL-2B] 公開判定・回答閲覧 RLS・全集計 RPC を「現在の pair_members」のみに厳格化
-- ============================================================================

create or replace function public.is_revealed(p_pair_id uuid, p_quiz_date date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total int;
  v_member_count int;
  v_completed_members int;
begin
  if not public.is_pair_member(p_pair_id) then
    return false;
  end if;

  select coalesce(array_length(ds.question_ids, 1), 0)
    into v_total
  from public.daily_sets ds
  where ds.pair_id = p_pair_id
    and ds.quiz_date = p_quiz_date;

  if v_total is null or v_total <= 0 then
    return false;
  end if;

  select count(*)
    into v_member_count
  from public.pair_members pm
  where pm.pair_id = p_pair_id;

  if v_member_count < 2 then
    return false;
  end if;

  -- 退会済み元パートナーの回答が公開判定に混入しないよう、現在の pair_members とのみ結合
  select count(*)
    into v_completed_members
  from (
    select a.user_id
    from public.answers a
    join public.pair_members pm
      on pm.pair_id = a.pair_id
     and pm.user_id = a.user_id
    join public.daily_sets ds
      on ds.pair_id = a.pair_id
     and ds.quiz_date = a.quiz_date
    where a.pair_id = p_pair_id
      and a.quiz_date = p_quiz_date
      and a.question_id = any(ds.question_ids)
    group by a.user_id
    having count(distinct a.question_id) >= v_total
  ) sub;

  return v_completed_members >= 2;
end;
$$;

revoke all on function public.is_revealed(uuid, date) from public, anon;
grant execute on function public.is_revealed(uuid, date) to authenticated;

-- answers の SELECT RLS: 自分の回答、または「現在同じペアに所属しているパートナー」の公開済み回答のみ
alter policy "answers_select_self_or_revealed"
  on public.answers
  using (
    user_id = (select auth.uid())
    or (
      public.can_view_partner_answers(pair_id, quiz_date)
      and exists (
        select 1
        from public.pair_members pm
        where pm.pair_id = answers.pair_id
          and pm.user_id = answers.user_id
      )
    )
  );

-- ============================================================================
-- 5. [HIGH-2] pair_ai_reports の RLS 強化（breakup_reflection は作成者本人のみ閲覧可能）
-- ============================================================================

alter policy "pair_ai_reports_select_premium_member"
  on public.pair_ai_reports
  using (
    public.is_pair_member(pair_id)
    and public.is_pair_premium(pair_id)
    and (
      coalesce(report_json->>'reportType', 'compatibility') <> 'breakup_reflection'
      or generated_by = (select auth.uid())
    )
  );

-- ============================================================================
-- 6. [CRITICAL-3] AI レポート利用ログ ＆ クォータ予約の完全堅牢化
--    - user_id の ON DELETE CASCADE を廃止（ON DELETE SET NULL）し、退会による回数リセットを防止
--    - payer_user_id ＆ subscription_key_hash を記録し、別ペア作成＋使い捨てアカウントによる無限生成を防止
-- ============================================================================

alter table public.ai_report_usage_logs
  alter column user_id drop not null;

do $$
declare
  v_conname text;
begin
  select c.conname
    into v_conname
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.ai_report_usage_logs'::regclass
    and c.contype = 'f'
    and c.confrelid = 'auth.users'::regclass
    and array_length(c.conkey, 1) = 1
    and c.conkey[1] = (
      select a.attnum
      from pg_catalog.pg_attribute a
      where a.attrelid = 'public.ai_report_usage_logs'::regclass
        and a.attname = 'user_id'
    );

  if v_conname is not null then
    execute format('alter table public.ai_report_usage_logs drop constraint %I', v_conname);
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'ai_report_usage_logs_user_id_fkey'
      and conrelid = 'public.ai_report_usage_logs'::regclass
  ) then
    alter table public.ai_report_usage_logs
      add constraint ai_report_usage_logs_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete set null;
  end if;
end $$;

alter table public.ai_report_usage_logs
  add column if not exists payer_user_id uuid references auth.users(id) on delete set null;

alter table public.ai_report_usage_logs
  add column if not exists subscription_key_hash text;

create index if not exists idx_ai_report_usage_logs_payer_created
  on public.ai_report_usage_logs (payer_user_id, created_at desc)
  where payer_user_id is not null;

create index if not exists idx_ai_report_usage_logs_subhash_created
  on public.ai_report_usage_logs (subscription_key_hash, created_at desc)
  where subscription_key_hash is not null;

-- 既存直近30日分の利用ログへ可能な範囲で payer_user_id / subscription_key_hash をバックフィル
update public.ai_report_usage_logs l
set
  payer_user_id = sub.payer_uid,
  subscription_key_hash = pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(sub.rc_id, sub.payer_uid::text), 'UTF8')),
    'hex'
  )
from (
  select distinct on (pm.pair_id)
    pm.pair_id,
    us.user_id as payer_uid,
    nullif(trim(coalesce(us.revenuecat_app_user_id, '')), '') as rc_id
  from public.pair_members pm
  join public.user_subscriptions us on us.user_id = pm.user_id
  where public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  order by pm.pair_id, us.updated_at desc
) sub
where l.pair_id = sub.pair_id
  and l.payer_user_id is null
  and l.created_at >= now() - interval '30 days';

-- Edge Function (service_role) 専用: 呼び出し者・ペア・課金者・サブスク識別子の全軸でアトミックに枠予約
create or replace function public.reserve_ai_report_quota(
  p_user_id uuid,
  p_pair_id uuid,
  p_today_date date,
  p_pair_tz text default 'Asia/Tokyo',
  p_mode text default 'compatibility',
  p_locale text default 'ja',
  p_daily_limit int default 2,
  p_monthly_limit int default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := public.sanitize_timezone(p_pair_tz, 'Asia/Tokyo');
  v_mode text := case when p_mode = 'breakup_reflection' then 'breakup_reflection' else 'compatibility' end;
  v_locale text := case
    when p_locale in ('ja', 'en', 'fr', 'ko', 'ru', 'th', 'zh-Hans', 'zh-Hant') then p_locale
    else 'en'
  end;
  v_window_start timestamptz := now() - interval '30 days';
  v_payer_uid uuid;
  v_payer_rc_id text;
  v_sub_hash text;
  v_user_daily int := 0;
  v_pair_daily int := 0;
  v_payer_daily int := 0;
  v_sub_daily int := 0;
  v_user_monthly int := 0;
  v_pair_monthly int := 0;
  v_payer_monthly int := 0;
  v_sub_monthly int := 0;
  v_lock_key int;
  v_usage_id uuid;
begin
  if p_user_id is null or p_pair_id is null or p_today_date is null then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;

  -- ペア内の有効課金者を特定（本人優先、なければパートナー）
  select
    us.user_id,
    nullif(trim(coalesce(us.revenuecat_app_user_id, '')), '')
  into v_payer_uid, v_payer_rc_id
  from public.pair_members pm
  join public.user_subscriptions us on us.user_id = pm.user_id
  where pm.pair_id = p_pair_id
    and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  order by (case when us.user_id = p_user_id then 0 else 1 end), us.updated_at desc
  limit 1;

  if v_payer_uid is null then
    v_payer_uid := p_user_id;
  end if;

  v_sub_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(v_payer_rc_id, v_payer_uid::text), 'UTF8')),
    'hex'
  );

  -- デッドロック回避のためロックキーをソート順で逐次取得（プランナ再配置を防止）
  for v_lock_key in
    select distinct pg_catalog.hashtext(k) as lk
    from unnest(array[
      'ai_quota_user:' || p_user_id::text,
      'ai_quota_pair:' || p_pair_id::text,
      'ai_quota_payer:' || v_payer_uid::text,
      'ai_quota_sub:' || v_sub_hash
    ]) as k
    order by lk asc
  loop
    perform pg_catalog.pg_advisory_xact_lock(v_lock_key);
  end loop;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today_date),
    count(*)
  into v_user_daily, v_user_monthly
  from public.ai_report_usage_logs
  where user_id = p_user_id
    and created_at >= v_window_start;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today_date),
    count(*)
  into v_pair_daily, v_pair_monthly
  from public.ai_report_usage_logs
  where pair_id = p_pair_id
    and created_at >= v_window_start;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today_date),
    count(*)
  into v_payer_daily, v_payer_monthly
  from public.ai_report_usage_logs
  where payer_user_id = v_payer_uid
    and created_at >= v_window_start;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today_date),
    count(*)
  into v_sub_daily, v_sub_monthly
  from public.ai_report_usage_logs
  where subscription_key_hash = v_sub_hash
    and created_at >= v_window_start;

  if greatest(v_user_daily, v_pair_daily, v_payer_daily, v_sub_daily) >= p_daily_limit then
    return jsonb_build_object(
      'ok', false,
      'error', 'DAILY_LIMIT_EXCEEDED',
      'limit', p_daily_limit
    );
  end if;

  if greatest(v_user_monthly, v_pair_monthly, v_payer_monthly, v_sub_monthly) >= p_monthly_limit then
    return jsonb_build_object(
      'ok', false,
      'error', 'MONTHLY_LIMIT_EXCEEDED',
      'limit', p_monthly_limit
    );
  end if;

  insert into public.ai_report_usage_logs (
    user_id,
    pair_id,
    payer_user_id,
    subscription_key_hash,
    report_mode,
    locale
  )
  values (
    p_user_id,
    p_pair_id,
    v_payer_uid,
    v_sub_hash,
    v_mode,
    v_locale
  )
  returning id into v_usage_id;

  return jsonb_build_object(
    'ok', true,
    'usage_id', v_usage_id
  );
end;
$$;

revoke all on function public.reserve_ai_report_quota(uuid, uuid, date, text, text, text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_report_quota(uuid, uuid, date, text, text, text, int, int) to service_role;

-- ============================================================================
-- 7. [HIGH-1] RevenueCat Webhook 向けアトミック単調課金状態 Upsert RPC
--    - SELECT -> UPSERT の TOCTOU 競合を解消し、古い event_timestamp_ms による巻き戻りを原子的に拒否
-- ============================================================================

create or replace function public.upsert_user_subscription_monotonic(
  p_user_id uuid,
  p_entitlement_id text,
  p_product_id text,
  p_store text,
  p_status text,
  p_expires_at timestamptz,
  p_will_renew boolean,
  p_revenuecat_app_user_id text,
  p_event_timestamp_ms bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_applied_uid uuid;
begin
  if p_user_id is null then
    return jsonb_build_object('applied', false, 'reason', 'invalid_user_id');
  end if;

  insert into public.user_subscriptions (
    user_id,
    entitlement_id,
    product_id,
    store,
    status,
    expires_at,
    will_renew,
    revenuecat_app_user_id,
    last_event_timestamp_ms,
    updated_at
  )
  values (
    p_user_id,
    coalesce(nullif(trim(p_entitlement_id), ''), 'premium'),
    p_product_id,
    coalesce(nullif(trim(p_store), ''), 'PLAY_STORE'),
    p_status,
    p_expires_at,
    coalesce(p_will_renew, false),
    coalesce(nullif(trim(p_revenuecat_app_user_id), ''), p_user_id::text),
    p_event_timestamp_ms,
    now()
  )
  on conflict (user_id) do update
    set entitlement_id = excluded.entitlement_id,
        product_id = excluded.product_id,
        store = excluded.store,
        status = excluded.status,
        expires_at = excluded.expires_at,
        will_renew = excluded.will_renew,
        revenuecat_app_user_id = excluded.revenuecat_app_user_id,
        last_event_timestamp_ms = coalesce(
          excluded.last_event_timestamp_ms,
          public.user_subscriptions.last_event_timestamp_ms
        ),
        updated_at = now()
    where excluded.last_event_timestamp_ms is null
       or public.user_subscriptions.last_event_timestamp_ms is null
       or excluded.last_event_timestamp_ms >= public.user_subscriptions.last_event_timestamp_ms
  returning user_id into v_applied_uid;

  if v_applied_uid is null then
    return jsonb_build_object('applied', false, 'reason', 'stale_event');
  end if;

  return jsonb_build_object('applied', true, 'user_id', v_applied_uid);
exception when foreign_key_violation then
  return jsonb_build_object('applied', false, 'reason', 'unknown_user');
end;
$$;

revoke all on function public.upsert_user_subscription_monotonic(uuid, text, text, text, text, timestamptz, boolean, text, bigint) from public, anon, authenticated;
grant execute on function public.upsert_user_subscription_monotonic(uuid, text, text, text, text, timestamptz, boolean, text, bigint) to service_role;

-- ============================================================================
-- 8. [HIGH-3] 出題 RPC（クライアントのプール絞り込み操作・配列DoSを完全無効化）
-- ============================================================================

create or replace function public.get_or_create_daily_set(p_question_pool text[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_today date;
  v_set public.daily_sets;
  v_selected text[];
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    raise exception 'NOT_IN_PAIR';
  end if;

  v_today := public.today_in_pair_tz(v_pair_id);

  select * into v_set
  from public.daily_sets
  where pair_id = v_pair_id
    and quiz_date = v_today;

  if v_set.id is null then
    -- p_question_pool は後方互換引数としてのみ受け取り、出題プールは常にサーバー権威（同梱 q1..q120 + 有効な extra_questions）を使用
    with pool as (
      select ('q' || gs::text) as q_id
      from pg_catalog.generate_series(1, 120) as gs
      union
      select eq.id as q_id
      from public.extra_questions eq
      where eq.is_active = true
    ),
    last_asked as (
      select a_q.q_id, max(ds.quiz_date) as last_date
      from public.daily_sets ds
      cross join lateral unnest(ds.question_ids) as a_q(q_id)
      where ds.pair_id = v_pair_id
      group by a_q.q_id
    ),
    nostalgic_pick as (
      select p.q_id
      from pool p
      join last_asked la on la.q_id = p.q_id
      where la.last_date <= v_today - 90
      order by la.last_date asc, pg_catalog.random()
      limit 1
    ),
    primary_picks as (
      select p.q_id
      from pool p
      left join last_asked la on la.q_id = p.q_id
      where p.q_id not in (select q_id from nostalgic_pick)
      order by
        case
          when la.last_date is null then 0
          when la.last_date <= v_today - 90 then 1
          else 2
        end asc,
        la.last_date asc nulls first,
        pg_catalog.random()
      limit (3 - (select count(*) from nostalgic_pick))
    ),
    final_picks as (
      select q_id from primary_picks
      union all
      select q_id from nostalgic_pick
    )
    select array_agg(q_id order by pg_catalog.random()) into v_selected from final_picks;

    if v_selected is null or array_length(v_selected, 1) = 0 then
      raise exception 'EMPTY_QUESTION_POOL';
    end if;

    insert into public.daily_sets (pair_id, quiz_date, question_ids)
    values (v_pair_id, v_today, v_selected)
    on conflict (pair_id, quiz_date) do nothing;

    select * into v_set
    from public.daily_sets
    where pair_id = v_pair_id
      and quiz_date = v_today;
  end if;

  update public.pairs
  set last_active_at = now()
  where id = v_pair_id;

  return jsonb_build_object(
    'id', v_set.id,
    'pair_id', v_set.pair_id,
    'quiz_date', v_set.quiz_date,
    'question_ids', v_set.question_ids
  );
end;
$$;

revoke all on function public.get_or_create_daily_set(text[]) from public, anon;
grant execute on function public.get_or_create_daily_set(text[]) to authenticated;

create or replace function public.get_or_create_past_daily_set(
  p_quiz_date date,
  p_question_pool text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_today date;
  v_pair_start_date date;
  v_set public.daily_sets;
  v_selected text[];
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    raise exception 'NOT_IN_PAIR';
  end if;

  v_today := public.today_in_pair_tz(v_pair.id);
  v_pair_start_date := least(
    v_today,
    (v_pair.created_at at time zone public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo'))::date,
    coalesce(
      (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
      v_today
    )
  );

  if p_quiz_date is null or p_quiz_date >= v_today or p_quiz_date < v_pair_start_date then
    raise exception 'INVALID_PAST_DATE';
  end if;

  select * into v_set
  from public.daily_sets
  where pair_id = v_pair.id
    and quiz_date = p_quiz_date;

  if v_set.id is null then
    if not public.is_pair_premium(v_pair.id) then
      raise exception 'PREMIUM_REQUIRED';
    end if;

    with pool as (
      select ('q' || gs::text) as q_id
      from pg_catalog.generate_series(1, 120) as gs
      union
      select eq.id as q_id
      from public.extra_questions eq
      where eq.is_active = true
    ),
    last_asked as (
      select a_q.q_id, max(ds.quiz_date) as last_date
      from public.daily_sets ds
      cross join lateral unnest(ds.question_ids) as a_q(q_id)
      where ds.pair_id = v_pair.id
      group by a_q.q_id
    ),
    nostalgic_pick as (
      select p.q_id
      from pool p
      join last_asked la on la.q_id = p.q_id
      where la.last_date <= v_today - 90
      order by la.last_date asc, pg_catalog.random()
      limit 1
    ),
    primary_picks as (
      select p.q_id
      from pool p
      left join last_asked la on la.q_id = p.q_id
      where p.q_id not in (select q_id from nostalgic_pick)
      order by
        case
          when la.last_date is null then 0
          when la.last_date <= v_today - 90 then 1
          else 2
        end asc,
        la.last_date asc nulls first,
        pg_catalog.random()
      limit (3 - (select count(*) from nostalgic_pick))
    ),
    final_picks as (
      select q_id from primary_picks
      union all
      select q_id from nostalgic_pick
    )
    select array_agg(q_id order by pg_catalog.random()) into v_selected from final_picks;

    if v_selected is null or array_length(v_selected, 1) = 0 then
      raise exception 'EMPTY_QUESTION_POOL';
    end if;

    insert into public.daily_sets (pair_id, quiz_date, question_ids)
    values (v_pair.id, p_quiz_date, v_selected)
    on conflict (pair_id, quiz_date) do nothing;

    select * into v_set
    from public.daily_sets
    where pair_id = v_pair.id
      and quiz_date = p_quiz_date;
  end if;

  update public.pairs
  set last_active_at = now()
  where id = v_pair.id;

  return jsonb_build_object(
    'id', v_set.id,
    'pair_id', v_set.pair_id,
    'quiz_date', v_set.quiz_date,
    'question_ids', v_set.question_ids
  );
end;
$$;

revoke all on function public.get_or_create_past_daily_set(date, text[]) from public, anon;
grant execute on function public.get_or_create_past_daily_set(date, text[]) to authenticated;

-- ============================================================================
-- 9. [CRITICAL-1 / CRITICAL-2 / CRITICAL-2B / HIGH-4] ペア作成・コード再発行・参加・再連携・解除の全面堅牢化
-- ============================================================================

create or replace function public.create_pair(
  p_display_name text,
  p_timezone text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_code text;
  v_tries int := 0;
  v_profile_tz text;
  v_effective_tz text;
  v_clean_name text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if exists (select 1 from public.pair_members where user_id = v_uid) then
    raise exception 'ALREADY_IN_PAIR';
  end if;

  -- DB容量保護: 1ユーザーあたり1時間に最大5回までペア作成を許可
  if not public.check_and_record_rate_limit('create_pair', v_uid::text, 3600, 5) then
    raise exception 'TOO_MANY_ATTEMPTS';
  end if;

  select timezone into v_profile_tz
  from public.profiles
  where id = v_uid;

  v_effective_tz := public.sanitize_timezone(
    coalesce(nullif(trim(coalesce(p_timezone, '')), ''), v_profile_tz),
    'Asia/Tokyo'
  );
  v_clean_name := nullif(public.sanitize_display_name(p_display_name, ''), '');

  insert into public.profiles (id, display_name, timezone)
  values (v_uid, coalesce(v_clean_name, 'あなた'), v_effective_tz)
  on conflict (id) do update
    set display_name = coalesce(v_clean_name, public.profiles.display_name),
        timezone = coalesce(v_effective_tz, public.profiles.timezone),
        updated_at = now();

  loop
    v_tries := v_tries + 1;
    v_code := public.generate_invite_code();
    begin
      insert into public.pairs (invite_code, invite_expires_at, timezone)
      values (v_code, now() + interval '7 days', v_effective_tz)
      returning * into v_pair;
      exit;
    exception when unique_violation then
      if v_tries >= 10 then
        raise exception 'FAILED_TO_GENERATE_CODE';
      end if;
    end;
  end loop;

  insert into public.pair_members (pair_id, user_id)
  values (v_pair.id, v_uid);

  return jsonb_build_object(
    'pair_id', v_pair.id,
    'invite_code', v_pair.invite_code,
    'invite_expires_at', v_pair.invite_expires_at,
    'timezone', v_pair.timezone
  );
end;
$$;

revoke all on function public.create_pair(text, text) from public, anon;
grant execute on function public.create_pair(text, text) to authenticated;

create or replace function public.regenerate_invite_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_member_count int := 0;
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
  v_tries int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    raise exception 'NOT_IN_PAIR';
  end if;

  perform 1
  from public.pairs p
  where p.id = v_pair_id
  for update;

  select count(*) into v_member_count
  from public.pair_members
  where pair_id = v_pair_id;

  if v_member_count >= 2 then
    raise exception 'PAIR_IS_FULL';
  end if;

  -- 元パートナーの回答が残るペアへの第三者招待を防止（プライバシー保護）
  if exists (
    select 1
    from public.answers a
    where a.pair_id = v_pair_id
      and a.user_id <> v_uid
  ) then
    raise exception 'PAIR_HAS_FORMER_PARTNER_DATA';
  end if;

  if not public.check_and_record_rate_limit('regenerate_invite_code', v_pair_id::text, 3600, 10) then
    raise exception 'TOO_MANY_ATTEMPTS';
  end if;

  loop
    v_tries := v_tries + 1;
    v_code := public.generate_invite_code();
    begin
      update public.pairs
      set invite_code = v_code,
          invite_expires_at = v_expires,
          last_active_at = now()
      where id = v_pair_id;
      exit;
    exception when unique_violation then
      if v_tries >= 10 then
        raise exception 'FAILED_TO_GENERATE_CODE';
      end if;
    end;
  end loop;

  return jsonb_build_object(
    'pair_id', v_pair_id,
    'invite_code', v_code,
    'invite_expires_at', v_expires
  );
end;
$$;

revoke all on function public.regenerate_invite_code() from public, anon;
grant execute on function public.regenerate_invite_code() to authenticated;

-- パートナー再連携コード発行: 未公開回答盗み見・Google連携済み/課金者乗っ取り・DB容量枯渇攻撃を完全遮断
create or replace function public.issue_pair_relink_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_target_uid uuid;
  v_today date;
  v_target_is_anon boolean := false;
  v_target_email text := '';
  v_recent_issued int := 0;
  v_recent_used int := 0;
  v_code text;
  v_expires timestamptz := now() + interval '5 minutes';
  v_tries int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pm.pair_id
    into v_pair_id
  from public.pair_members pm
  where pm.user_id = v_uid;

  if v_pair_id is null then
    raise exception 'NOT_IN_PAIR';
  end if;

  perform 1
  from public.pairs p
  where p.id = v_pair_id
  for update;

  select pm.user_id
    into v_target_uid
  from public.pair_members pm
  where pm.pair_id = v_pair_id
    and pm.user_id <> v_uid
  order by pm.joined_at desc
  limit 1;

  if v_target_uid is null then
    raise exception 'PARTNER_NOT_CONNECTED';
  end if;

  -- [CRITICAL-2] Google 連携済みパートナーは本人の Google ログインで復元すべきであり、
  -- 相手による強制再連携（アカウント枠乗っ取り）を禁止する
  select coalesce(u.is_anonymous, false), coalesce(u.email, '')
    into v_target_is_anon, v_target_email
  from auth.users u
  where u.id = v_target_uid;

  if not v_target_is_anon
     or v_target_email <> ''
     or exists (
       select 1
       from auth.identities i
       where i.user_id = v_target_uid
         and coalesce(i.provider, '') <> 'anonymous'
     )
  then
    raise exception 'RELINK_USE_GOOGLE_SIGNIN';
  end if;

  -- [CRITICAL-2] 相手が有効な課金サブスクリプション保有中の場合は強制追い出しを防止
  if exists (
    select 1
    from public.user_subscriptions us
    where us.user_id = v_target_uid
      and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  ) then
    raise exception 'RELINK_TARGET_HAS_SUBSCRIPTION';
  end if;

  -- [CRITICAL-2] 相手が今日の質問に回答済みかつ未公開（自分が未回答）の間は、
  -- 再連携による未公開回答の盗み見（後出しジャンケン攻撃）を防ぐため発行を禁止
  v_today := public.today_in_pair_tz(v_pair_id);
  if not public.is_revealed(v_pair_id, v_today)
     and exists (
       select 1
       from public.answers a
       where a.pair_id = v_pair_id
         and a.quiz_date = v_today
         and a.user_id = v_target_uid
     )
  then
    raise exception 'RELINK_FINISH_TODAY_FIRST';
  end if;

  -- [HIGH-4] DB容量枯渇・悪用対策: 24時間あたり最大5回発行、30日あたり最大2回再連携完了まで
  select count(*)
    into v_recent_issued
  from public.pair_relink_codes
  where pair_id = v_pair_id
    and created_at > now() - interval '24 hours';

  if v_recent_issued >= 5 then
    raise exception 'RELINK_RATE_LIMITED';
  end if;

  select count(*)
    into v_recent_used
  from public.pair_relink_codes
  where pair_id = v_pair_id
    and used_at is not null
    and used_at > now() - interval '30 days';

  if v_recent_used >= 2 then
    raise exception 'RELINK_RATE_LIMITED';
  end if;

  update public.pair_relink_codes
  set expires_at = now() - interval '1 second'
  where pair_id = v_pair_id
    and used_at is null
    and expires_at > now();

  loop
    v_tries := v_tries + 1;
    v_code := public.generate_invite_code();

    if exists (select 1 from public.pairs where invite_code = v_code) then
      if v_tries >= 10 then
        raise exception 'FAILED_TO_GENERATE_CODE';
      end if;
      continue;
    end if;

    begin
      insert into public.pair_relink_codes (
        pair_id,
        code,
        issued_by_user_id,
        target_user_id,
        expires_at
      )
      values (
        v_pair_id,
        v_code,
        v_uid,
        v_target_uid,
        v_expires
      );
      exit;
    exception when unique_violation then
      if v_tries >= 10 then
        raise exception 'FAILED_TO_GENERATE_CODE';
      end if;
    end;
  end loop;

  update public.pairs
  set last_active_at = now()
  where id = v_pair_id;

  return jsonb_build_object(
    'pair_id', v_pair_id,
    'relink_code', v_code,
    'expires_at', v_expires,
    'expires_in_seconds', 300
  );
end;
$$;

revoke all on function public.issue_pair_relink_code() from public, anon;
grant execute on function public.issue_pair_relink_code() to authenticated;

-- [CRITICAL-1 / CRITICAL-2 / CRITICAL-2B] join_pair:
--   - 失敗時に例外を投げず { ok: false, error } を返すことで pair_join_attempts の記録を確実に永続化
--   - 15分あたり5回（ユーザー単位）・15回（同一コードハッシュ全体）で総当たりを厳格ブロック
--   - 2人目参加直後に固定招待コードをローテーション＆失効させ、使い回し・元パートナーの無断再参加を遮断
create or replace function public.join_pair(p_invite_code text, p_display_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_code text;
  v_code_hash text;
  v_recent_attempts int;
  v_code_attempts int;
  v_pair public.pairs;
  v_member_count int;
  v_relink public.pair_relink_codes;
  v_target_is_anon boolean := false;
  v_target_email text := '';
  v_today date;
  v_recent_used int := 0;
  v_old_name text;
  v_req_name text;
  v_final_name text;
  v_rotated_code text;
  v_tries int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- 並列実行による試行回数制限 TOCTOU を防止
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('join_pair_user:' || v_uid::text)
  );

  if exists (select 1 from public.pair_members where user_id = v_uid) then
    raise exception 'ALREADY_IN_PAIR';
  end if;

  select count(*)
    into v_recent_attempts
  from public.pair_join_attempts
  where user_id = v_uid
    and attempted_at > now() - interval '15 minutes';

  if v_recent_attempts >= 5 then
    raise exception 'TOO_MANY_ATTEMPTS';
  end if;

  v_clean_code := upper(pg_catalog.regexp_replace(coalesce(p_invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_code_hash := case
    when length(v_clean_code) >= 4 then
      pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_clean_code, 'UTF8')), 'hex')
    else null
  end;

  -- 同一コードへの複数匿名アカウントによる分散総当たりを防止
  if v_code_hash is not null then
    select count(*)
      into v_code_attempts
    from public.pair_join_attempts
    where code_hash = v_code_hash
      and attempted_at > now() - interval '15 minutes';

    if v_code_attempts >= 15 then
      raise exception 'TOO_MANY_ATTEMPTS';
    end if;
  end if;

  -- 試行ログを記録（以降の失敗は例外ではなく JSONB 返却でコミットさせ、ロールバック回避を完全防止）
  insert into public.pair_join_attempts (user_id, code_hash)
  values (v_uid, v_code_hash);

  if length(v_clean_code) < 6 or length(v_clean_code) > 16 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_INVITE_CODE');
  end if;

  v_req_name := nullif(public.sanitize_display_name(p_display_name, ''), '');

  -- 1) 通常招待コード
  select * into v_pair
  from public.pairs
  where invite_code = v_clean_code
  for update;

  if v_pair.id is not null then
    if v_pair.invite_expires_at < now() then
      return jsonb_build_object('ok', false, 'error', 'INVITE_CODE_EXPIRED');
    end if;

    select count(*) into v_member_count
    from public.pair_members
    where pair_id = v_pair.id;

    if v_member_count >= 2 then
      return jsonb_build_object('ok', false, 'error', 'PAIR_IS_FULL');
    end if;

    -- 既に退会済み元パートナーの回答履歴が残っているペアへの新規第三者参加を禁止
    if exists (
      select 1
      from public.answers a
      where a.pair_id = v_pair.id
        and a.user_id not in (
          select pm.user_id
          from public.pair_members pm
          where pm.pair_id = v_pair.id
        )
    ) then
      return jsonb_build_object('ok', false, 'error', 'PAIR_HAS_FORMER_PARTNER_DATA');
    end if;

    insert into public.profiles (id, display_name)
    values (v_uid, coalesce(v_req_name, 'あなた'))
    on conflict (id) do update
      set display_name = coalesce(v_req_name, public.profiles.display_name),
          updated_at = now();

    insert into public.pair_members (pair_id, user_id)
    values (v_pair.id, v_uid);

    -- 使用済み招待コードを即座にローテーション＆失効（ワンタイム化）
    v_tries := 0;
    loop
      v_tries := v_tries + 1;
      v_rotated_code := public.generate_invite_code();
      begin
        update public.pairs
        set invite_code = v_rotated_code,
            invite_expires_at = now() - interval '1 second',
            last_active_at = now()
        where id = v_pair.id;
        exit;
      exception when unique_violation then
        if v_tries >= 10 then
          update public.pairs
          set invite_expires_at = now() - interval '1 second',
              last_active_at = now()
          where id = v_pair.id;
          v_rotated_code := v_pair.invite_code;
          exit;
        end if;
      end;
    end loop;

    return jsonb_build_object(
      'ok', true,
      'pair_id', v_pair.id,
      'invite_code', v_rotated_code,
      'timezone', v_pair.timezone,
      'relinked', false
    );
  end if;

  -- 2) 5分ワンタイム再連携コード
  select * into v_relink
  from public.pair_relink_codes
  where code = v_clean_code
  for update;

  if v_relink.id is null then
    return jsonb_build_object('ok', false, 'error', 'INVITE_CODE_NOT_FOUND');
  end if;

  if v_relink.used_at is not null then
    return jsonb_build_object('ok', false, 'error', 'RELINK_CODE_USED');
  end if;

  if v_relink.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'RELINK_CODE_EXPIRED');
  end if;

  if v_relink.issued_by_user_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'CANNOT_RELINK_SELF');
  end if;

  select * into v_pair
  from public.pairs
  where id = v_relink.pair_id
  for update;

  if v_pair.id is null then
    return jsonb_build_object('ok', false, 'error', 'RELINK_PAIR_CHANGED');
  end if;

  if not exists (
    select 1 from public.pair_members
    where pair_id = v_pair.id and user_id = v_relink.issued_by_user_id
  ) or not exists (
    select 1 from public.pair_members
    where pair_id = v_pair.id and user_id = v_relink.target_user_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'RELINK_PAIR_CHANGED');
  end if;

  -- 再連携実行時点でも安全条件を再検証（発行後のGoogle連携・課金・当日回答による競合回避）
  select coalesce(u.is_anonymous, false), coalesce(u.email, '')
    into v_target_is_anon, v_target_email
  from auth.users u
  where u.id = v_relink.target_user_id;

  if not v_target_is_anon
     or v_target_email <> ''
     or exists (
       select 1
       from auth.identities i
       where i.user_id = v_relink.target_user_id
         and coalesce(i.provider, '') <> 'anonymous'
     )
  then
    return jsonb_build_object('ok', false, 'error', 'RELINK_USE_GOOGLE_SIGNIN');
  end if;

  if exists (
    select 1
    from public.user_subscriptions us
    where us.user_id = v_relink.target_user_id
      and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  ) then
    return jsonb_build_object('ok', false, 'error', 'RELINK_TARGET_HAS_SUBSCRIPTION');
  end if;

  v_today := (now() at time zone public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo'))::date;
  if exists (
    select 1
    from public.answers a
    where a.pair_id = v_pair.id
      and a.quiz_date = v_today
      and a.user_id = v_relink.target_user_id
  ) and not exists (
    select 1
    from public.daily_sets ds
    where ds.pair_id = v_pair.id
      and ds.quiz_date = v_today
      and coalesce(array_length(ds.question_ids, 1), 0) > 0
      and (
        select count(distinct a1.question_id)
        from public.answers a1
        where a1.pair_id = v_pair.id
          and a1.quiz_date = v_today
          and a1.user_id = v_relink.issued_by_user_id
          and a1.question_id = any(ds.question_ids)
      ) >= array_length(ds.question_ids, 1)
      and (
        select count(distinct a2.question_id)
        from public.answers a2
        where a2.pair_id = v_pair.id
          and a2.quiz_date = v_today
          and a2.user_id = v_relink.target_user_id
          and a2.question_id = any(ds.question_ids)
      ) >= array_length(ds.question_ids, 1)
  ) then
    return jsonb_build_object('ok', false, 'error', 'RELINK_FINISH_TODAY_FIRST');
  end if;

  select count(*)
    into v_recent_used
  from public.pair_relink_codes
  where pair_id = v_pair.id
    and used_at is not null
    and used_at > now() - interval '30 days';

  if v_recent_used >= 2 then
    return jsonb_build_object('ok', false, 'error', 'RELINK_RATE_LIMITED');
  end if;

  update public.pair_relink_codes
  set used_at = now(),
      used_by_user_id = v_uid
  where id = v_relink.id;

  update public.pair_relink_codes
  set expires_at = now() - interval '1 second'
  where pair_id = v_pair.id
    and id <> v_relink.id
    and used_at is null
    and expires_at > now();

  select display_name into v_old_name
  from public.profiles
  where id = v_relink.target_user_id;

  if v_req_name is not null and v_req_name <> 'あなた' then
    v_final_name := v_req_name;
  elsif nullif(public.sanitize_display_name(v_old_name, ''), '') is not null then
    v_final_name := public.sanitize_display_name(v_old_name, 'あなた');
  else
    v_final_name := 'あなた';
  end if;

  insert into public.profiles (id, display_name)
  values (v_uid, v_final_name)
  on conflict (id) do update
    set display_name = case
          when public.profiles.display_name = 'あなた' or trim(public.profiles.display_name) = '' then v_final_name
          else public.profiles.display_name
        end,
        updated_at = now();

  update public.profiles
  set expo_push_token = null,
      updated_at = now()
  where id = v_relink.target_user_id;

  update public.answers
  set user_id = v_uid
  where pair_id = v_pair.id
    and user_id = v_relink.target_user_id;

  update public.push_notification_logs
  set sender_id = v_uid
  where pair_id = v_pair.id
    and sender_id = v_relink.target_user_id;

  update public.pair_ai_reports
  set generated_by = v_uid
  where pair_id = v_pair.id
    and generated_by = v_relink.target_user_id
    and coalesce(report_json->>'reportType', 'compatibility') <> 'breakup_reflection';

  update public.pair_members
  set user_id = v_uid
  where pair_id = v_pair.id
    and user_id = v_relink.target_user_id;

  update public.pairs
  set last_active_at = now()
  where id = v_pair.id;

  return jsonb_build_object(
    'ok', true,
    'pair_id', v_pair.id,
    'invite_code', v_pair.invite_code,
    'timezone', v_pair.timezone,
    'relinked', true
  );
end;
$$;

revoke all on function public.join_pair(text, text) from public, anon;
grant execute on function public.join_pair(text, text) to authenticated;

-- ペア解除時に残存ペアの招待コードを即座に失効＆ローテーション（離脱者の無断再参加を防止）
create or replace function public.leave_pair()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_remaining int;
  v_rotated_code text;
  v_tries int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return;
  end if;

  perform 1
  from public.pairs
  where id = v_pair_id
  for update;

  delete from public.pair_members
  where user_id = v_uid;

  select count(*) into v_remaining
  from public.pair_members
  where pair_id = v_pair_id;

  if v_remaining = 0 then
    delete from public.pairs where id = v_pair_id;
  else
    -- 既存の未使用再連携コードも即座に失効
    update public.pair_relink_codes
    set expires_at = now() - interval '1 second'
    where pair_id = v_pair_id
      and used_at is null
      and expires_at > now();

    loop
      v_tries := v_tries + 1;
      v_rotated_code := public.generate_invite_code();
      begin
        update public.pairs
        set invite_code = v_rotated_code,
            invite_expires_at = now() - interval '1 second',
            last_active_at = now()
        where id = v_pair_id;
        exit;
      exception when unique_violation then
        if v_tries >= 10 then
          update public.pairs
          set invite_expires_at = now() - interval '1 second',
              last_active_at = now()
          where id = v_pair_id;
          exit;
        end if;
      end;
    end loop;
  end if;
end;
$$;

revoke all on function public.leave_pair() from public, anon;
grant execute on function public.leave_pair() to authenticated;

-- ============================================================================
-- 10. 各種取得 RPC を現在のパートナー ID (v_partner_id) ベースへ厳格化 ＆ 入力上限追加
-- ============================================================================

-- get_pair_state: 2人連携完了後および期限切れ後は招待コードを返却しない
create or replace function public.get_pair_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_my_name text;
  v_my_tz text;
  v_pair public.pairs;
  v_partner_id uuid;
  v_partner_name text;
  v_today date;
  v_pair_start_date date;
  v_is_premium boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select display_name, timezone into v_my_name, v_my_tz
  from public.profiles
  where id = v_uid;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    select exists (
      select 1
      from public.user_subscriptions us
      where us.user_id = v_uid
        and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
    ) into v_is_premium;

    return jsonb_build_object(
      'has_pair', false,
      'is_pair_connected', false,
      'my_name', coalesce(v_my_name, 'あなた'),
      'partner_name', null,
      'pair_id', null,
      'invite_code', null,
      'invite_expires_at', null,
      'today_date', (now() at time zone public.sanitize_timezone(v_my_tz, 'Asia/Tokyo'))::date,
      'pair_start_date', null,
      'is_premium', v_is_premium
    );
  end if;

  select pm.user_id, pr.display_name
    into v_partner_id, v_partner_name
  from public.pair_members pm
  left join public.profiles pr on pr.id = pm.user_id
  where pm.pair_id = v_pair.id
    and pm.user_id <> v_uid
  limit 1;

  v_today := public.today_in_pair_tz(v_pair.id);
  v_is_premium := public.is_pair_premium(v_pair.id);
  v_pair_start_date := least(
    v_today,
    (v_pair.created_at at time zone public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo'))::date,
    coalesce(
      (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
      v_today
    )
  );

  return jsonb_build_object(
    'has_pair', true,
    'is_pair_connected', v_partner_id is not null,
    'my_name', coalesce(v_my_name, 'あなた'),
    'partner_name', coalesce(v_partner_name, 'パートナー'),
    'pair_id', v_pair.id,
    'invite_code', case
      when v_partner_id is null and v_pair.invite_expires_at > now() then v_pair.invite_code
      else null
    end,
    'invite_expires_at', case
      when v_partner_id is null and v_pair.invite_expires_at > now() then v_pair.invite_expires_at
      else null
    end,
    'today_date', v_today,
    'pair_start_date', v_pair_start_date,
    'is_premium', v_is_premium
  );
end;
$$;

revoke all on function public.get_pair_state() from public, anon;
grant execute on function public.get_pair_state() to authenticated;

create or replace function public.get_day_status(p_quiz_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_partner_id uuid;
  v_date date;
  v_question_ids text[];
  v_total int := 0;
  v_my_count int := 0;
  v_partner_count int := 0;
  v_partner_connected boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return jsonb_build_object(
      'has_pair', false,
      'partner_connected', false,
      'quiz_date', null,
      'total_questions', 0,
      'my_answered_count', 0,
      'partner_answered_count', 0,
      'is_my_completed', false,
      'is_partner_completed', false,
      'is_revealed', false
    );
  end if;

  v_date := coalesce(p_quiz_date, public.today_in_pair_tz(v_pair_id));

  select user_id into v_partner_id
  from public.pair_members
  where pair_id = v_pair_id
    and user_id <> v_uid
  limit 1;

  v_partner_connected := (v_partner_id is not null);

  select question_ids into v_question_ids
  from public.daily_sets
  where pair_id = v_pair_id and quiz_date = v_date;

  v_total := coalesce(array_length(v_question_ids, 1), 0);

  if v_total > 0 then
    select
      count(distinct question_id) filter (where user_id = v_uid),
      count(distinct question_id) filter (where v_partner_id is not null and user_id = v_partner_id)
    into v_my_count, v_partner_count
    from public.answers
    where pair_id = v_pair_id
      and quiz_date = v_date
      and question_id = any(v_question_ids);
  end if;

  return jsonb_build_object(
    'has_pair', true,
    'partner_connected', v_partner_connected,
    'quiz_date', v_date,
    'total_questions', v_total,
    'my_answered_count', v_my_count,
    'partner_answered_count', v_partner_count,
    'is_my_completed', (v_total > 0 and v_my_count >= v_total),
    'is_partner_completed', (v_partner_connected and v_total > 0 and v_partner_count >= v_total),
    'is_revealed', (v_partner_connected and v_total > 0 and v_my_count >= v_total and v_partner_count >= v_total)
  );
end;
$$;

revoke all on function public.get_day_status(date) from public, anon;
grant execute on function public.get_day_status(date) to authenticated;

create or replace function public.get_past_question_history(
  p_question_ids text[],
  p_before_date date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_partner_id uuid;
  v_today date;
  v_cutoff date;
  v_capped_ids text[];
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return '[]'::jsonb;
  end if;

  select user_id into v_partner_id
  from public.pair_members
  where pair_id = v_pair_id
    and user_id <> v_uid
  limit 1;

  if v_partner_id is null then
    return '[]'::jsonb;
  end if;

  -- 配列サイズ DoS 防止（最大20件まで）
  v_capped_ids := coalesce((p_question_ids)[1:20], array[]::text[]);
  if coalesce(array_length(v_capped_ids, 1), 0) = 0 then
    return '[]'::jsonb;
  end if;

  v_today := public.today_in_pair_tz(v_pair_id);
  v_cutoff := least(coalesce(p_before_date, v_today), v_today);

  select coalesce(jsonb_agg(item), '[]'::jsonb)
  into v_result
  from (
    select distinct on (a_partner.question_id)
      jsonb_build_object(
        'question_id', a_partner.question_id,
        'quiz_date', a_partner.quiz_date,
        'my_answer', a_me.direction,
        'partner_answer', a_partner.direction
      ) as item
    from public.answers a_partner
    left join public.answers a_me
      on a_me.pair_id = a_partner.pair_id
     and a_me.quiz_date = a_partner.quiz_date
     and a_me.question_id = a_partner.question_id
     and a_me.user_id = v_uid
    where a_partner.pair_id = v_pair_id
      and a_partner.user_id = v_partner_id
      and a_partner.quiz_date < v_cutoff
      and a_partner.question_id = any(v_capped_ids)
      and public.can_view_partner_answers(v_pair_id, a_partner.quiz_date)
    order by a_partner.question_id, a_partner.quiz_date desc
  ) sub;

  return v_result;
end;
$$;

revoke all on function public.get_past_question_history(text[], date) from public, anon;
grant execute on function public.get_past_question_history(text[], date) to authenticated;

create or replace function public.get_pair_history(
  p_limit int default 30,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_partner_id uuid;
  v_today date;
  v_is_premium boolean := false;
  v_member_count int := 0;
  v_today_revealed boolean := false;
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return '[]'::jsonb;
  end if;

  v_today := public.today_in_pair_tz(v_pair_id);
  v_is_premium := public.is_pair_premium(v_pair_id);

  select user_id into v_partner_id
  from public.pair_members
  where pair_id = v_pair_id
    and user_id <> v_uid
  limit 1;

  v_member_count := case when v_partner_id is not null then 2 else 1 end;

  if v_member_count >= 2 then
    v_today_revealed := public.is_revealed(v_pair_id, v_today);
  end if;

  with paged_sets as (
    select
      ds.pair_id,
      ds.quiz_date,
      ds.question_ids,
      coalesce(array_length(ds.question_ids, 1), 0) as total_questions,
      (ds.quiz_date < v_today) as is_past_day
    from public.daily_sets ds
    where ds.pair_id = v_pair_id
      and coalesce(array_length(ds.question_ids, 1), 0) > 0
      and (
        ds.quiz_date < v_today
        or (ds.quiz_date = v_today and v_today_revealed)
      )
    order by ds.quiz_date desc
    limit v_limit
    offset v_offset
  ),
  paged_answers as (
    select
      a.quiz_date,
      a.question_id,
      a.user_id,
      a.direction
    from public.answers a
    join paged_sets ps
      on ps.pair_id = a.pair_id
     and ps.quiz_date = a.quiz_date
    where a.pair_id = v_pair_id
      and (a.user_id = v_uid or (v_partner_id is not null and a.user_id = v_partner_id))
      and a.question_id = any(ps.question_ids)
  ),
  day_counts as (
    select
      pa.quiz_date,
      count(distinct pa.question_id) filter (where pa.user_id = v_uid) as my_answered_count,
      count(distinct pa.question_id) filter (where v_partner_id is not null and pa.user_id = v_partner_id) as partner_answered_count
    from paged_answers pa
    group by pa.quiz_date
  ),
  enriched as (
    select
      ps.quiz_date,
      ps.question_ids,
      ps.total_questions,
      ps.is_past_day,
      coalesce(dc.my_answered_count, 0) as my_answered_count,
      coalesce(dc.partner_answered_count, 0) as partner_answered_count,
      (coalesce(dc.my_answered_count, 0) >= ps.total_questions) as is_my_completed,
      (v_member_count >= 2 and coalesce(dc.partner_answered_count, 0) >= ps.total_questions) as is_partner_completed,
      (
        v_member_count >= 2
        and coalesce(dc.my_answered_count, 0) >= ps.total_questions
        and coalesce(dc.partner_answered_count, 0) >= ps.total_questions
      ) as is_revealed
    from paged_sets ps
    left join day_counts dc on dc.quiz_date = ps.quiz_date
  ),
  answers_by_day as (
    select
      e.quiz_date,
      coalesce(jsonb_agg(
        jsonb_build_object(
          'question_id', u.q_id,
          'my_answer', pa_me.direction,
          'partner_answer', case
            when e.is_revealed or (e.is_past_day and v_is_premium and e.is_my_completed)
              then pa_partner.direction
            else null
          end
        )
        order by u.ord
      ), '[]'::jsonb) as answers_json
    from enriched e
    cross join lateral unnest(e.question_ids) with ordinality as u(q_id, ord)
    left join paged_answers pa_me
      on pa_me.quiz_date = e.quiz_date
     and pa_me.question_id = u.q_id
     and pa_me.user_id = v_uid
    left join paged_answers pa_partner
      on pa_partner.quiz_date = e.quiz_date
     and pa_partner.question_id = u.q_id
     and v_partner_id is not null
     and pa_partner.user_id = v_partner_id
    where e.is_revealed or e.is_my_completed
    group by e.quiz_date
  )
  select coalesce(jsonb_agg(
    case
      when e.is_revealed or e.is_my_completed then
        jsonb_build_object(
          'quiz_date', e.quiz_date,
          'question_ids', e.question_ids,
          'total_questions', e.total_questions,
          'my_answered_count', e.my_answered_count,
          'partner_answered_count', e.partner_answered_count,
          'is_my_completed', e.is_my_completed,
          'is_partner_completed', e.is_partner_completed,
          'is_revealed', e.is_revealed,
          'is_premium_unlocked', (
            not e.is_revealed
            and e.is_past_day
            and v_is_premium
            and e.is_my_completed
            and e.partner_answered_count > 0
          ),
          'can_answer_past_day', false,
          'is_locked_past_day', false,
          'answers', coalesce(abd.answers_json, '[]'::jsonb)
        )
      else
        jsonb_build_object(
          'quiz_date', e.quiz_date,
          'question_ids', e.question_ids,
          'total_questions', e.total_questions,
          'my_answered_count', e.my_answered_count,
          'partner_answered_count', e.partner_answered_count,
          'is_my_completed', false,
          'is_partner_completed', e.is_partner_completed,
          'is_revealed', false,
          'is_premium_unlocked', false,
          'can_answer_past_day', (e.is_past_day and v_is_premium),
          'is_locked_past_day', (e.is_past_day and not v_is_premium),
          'answers', '[]'::jsonb
        )
    end
    order by e.quiz_date desc
  ), '[]'::jsonb)
  into v_result
  from enriched e
  left join answers_by_day abd on abd.quiz_date = e.quiz_date;

  return v_result;
end;
$$;

revoke all on function public.get_pair_history(int, int) from public, anon;
grant execute on function public.get_pair_history(int, int) to authenticated;

create or replace function public.get_pair_calendar_summary(p_since_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_partner_id uuid;
  v_today date;
  v_pair_start_date date;
  v_is_premium boolean := false;
  v_member_count int := 0;
  v_days jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    return jsonb_build_object(
      'has_pair', false,
      'pair_start_date', null,
      'today_date', (now() at time zone 'Asia/Tokyo')::date,
      'is_premium', false,
      'days', '[]'::jsonb
    );
  end if;

  v_today := public.today_in_pair_tz(v_pair.id);
  v_is_premium := public.is_pair_premium(v_pair.id);

  select user_id into v_partner_id
  from public.pair_members
  where pair_id = v_pair.id
    and user_id <> v_uid
  limit 1;

  v_member_count := case when v_partner_id is not null then 2 else 1 end;

  v_pair_start_date := least(
    v_today,
    (v_pair.created_at at time zone public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo'))::date,
    coalesce(
      (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
      v_today
    )
  );

  with target_sets as (
    select
      ds.quiz_date,
      ds.question_ids,
      coalesce(array_length(ds.question_ids, 1), 0) as total_questions
    from public.daily_sets ds
    where ds.pair_id = v_pair.id
      and coalesce(array_length(ds.question_ids, 1), 0) > 0
      and (p_since_date is null or ds.quiz_date >= p_since_date)
  ),
  ans_counts as (
    select
      a.quiz_date,
      count(distinct a.question_id) filter (where a.user_id = v_uid) as my_cnt,
      count(distinct a.question_id) filter (where v_partner_id is not null and a.user_id = v_partner_id) as partner_cnt
    from public.answers a
    join target_sets ts on ts.quiz_date = a.quiz_date
    where a.pair_id = v_pair.id
      and (p_since_date is null or a.quiz_date >= p_since_date)
      and (a.user_id = v_uid or (v_partner_id is not null and a.user_id = v_partner_id))
      and a.question_id = any(ts.question_ids)
    group by a.quiz_date
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'quiz_date', ts.quiz_date,
      'total_questions', ts.total_questions,
      'my_answered_count', coalesce(ac.my_cnt, 0),
      'partner_answered_count', coalesce(ac.partner_cnt, 0),
      'is_my_completed', (coalesce(ac.my_cnt, 0) >= ts.total_questions),
      'is_partner_completed', (v_member_count >= 2 and coalesce(ac.partner_cnt, 0) >= ts.total_questions),
      'is_revealed', (
        v_member_count >= 2
        and coalesce(ac.my_cnt, 0) >= ts.total_questions
        and coalesce(ac.partner_cnt, 0) >= ts.total_questions
      )
    )
    order by ts.quiz_date desc
  ), '[]'::jsonb)
  into v_days
  from target_sets ts
  left join ans_counts ac on ac.quiz_date = ts.quiz_date;

  return jsonb_build_object(
    'has_pair', true,
    'pair_start_date', v_pair_start_date,
    'today_date', v_today,
    'is_premium', v_is_premium,
    'days', v_days
  );
end;
$$;

revoke all on function public.get_pair_calendar_summary(date) from public, anon;
grant execute on function public.get_pair_calendar_summary(date) to authenticated;

create or replace function public.get_pair_entitlement(p_locale text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_partner_id uuid;
  v_today date;
  v_pair_start_date date;
  v_member_count int := 0;
  v_my_sub public.user_subscriptions;
  v_partner_sub public.user_subscriptions;
  v_active_sub public.user_subscriptions;
  v_paid_by_me boolean := false;
  v_paid_by_partner boolean := false;
  v_is_premium boolean := false;
  v_revealed_days int := 0;
  v_past_partner_only_days int := 0;
  v_past_any_partial_days int := 0;
  v_my_past_completed_days int := 0;
  v_past_unanswered_days int := 0;
  v_analyzable_days int := 0;
  v_target_locale text;
  v_latest_report jsonb := null;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_locale in ('ja', 'en', 'fr', 'ko', 'ru', 'th', 'zh-Hans', 'zh-Hant') then
    v_target_locale := p_locale;
  else
    select locale into v_target_locale
    from public.profiles
    where id = v_uid;
    v_target_locale := coalesce(v_target_locale, 'ja');
  end if;

  select * into v_my_sub
  from public.user_subscriptions
  where user_id = v_uid;

  v_paid_by_me :=
    v_my_sub.user_id is not null
    and public.is_subscription_active(v_my_sub.status, v_my_sub.expires_at, v_my_sub.will_renew);

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is not null then
    v_today := public.today_in_pair_tz(v_pair.id);

    select pm.user_id into v_partner_id
    from public.pair_members pm
    where pm.pair_id = v_pair.id
      and pm.user_id <> v_uid
    limit 1;

    v_member_count := case when v_partner_id is not null then 2 else 1 end;

    v_pair_start_date := least(
      v_today,
      (v_pair.created_at at time zone public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo'))::date,
      coalesce(
        (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
        v_today
      )
    );

    if v_partner_id is not null then
      select us.* into v_partner_sub
      from public.user_subscriptions us
      where us.user_id = v_partner_id;

      v_paid_by_partner :=
        v_partner_sub.user_id is not null
        and public.is_subscription_active(
          v_partner_sub.status,
          v_partner_sub.expires_at,
          v_partner_sub.will_renew
        );
    end if;

    with ans_per_day as (
      select
        a.quiz_date,
        count(distinct a.question_id) filter (where a.user_id = v_uid) as my_cnt,
        count(distinct a.question_id) filter (where v_partner_id is not null and a.user_id = v_partner_id) as partner_cnt
      from public.answers a
      join public.daily_sets ds
        on ds.pair_id = a.pair_id
       and ds.quiz_date = a.quiz_date
      where a.pair_id = v_pair.id
        and (a.user_id = v_uid or (v_partner_id is not null and a.user_id = v_partner_id))
        and a.question_id = any(ds.question_ids)
      group by a.quiz_date
    ),
    day_summary as (
      select
        ds.quiz_date,
        coalesce(array_length(ds.question_ids, 1), 0) as total_q,
        coalesce(apd.my_cnt, 0) as my_cnt,
        coalesce(apd.partner_cnt, 0) as partner_cnt,
        (
          v_member_count >= 2
          and coalesce(array_length(ds.question_ids, 1), 0) > 0
          and coalesce(apd.my_cnt, 0) >= coalesce(array_length(ds.question_ids, 1), 0)
          and coalesce(apd.partner_cnt, 0) >= coalesce(array_length(ds.question_ids, 1), 0)
        ) as is_rev,
        (
          coalesce(array_length(ds.question_ids, 1), 0) > 0
          and coalesce(apd.my_cnt, 0) >= coalesce(array_length(ds.question_ids, 1), 0)
        ) as is_my_done
      from public.daily_sets ds
      left join ans_per_day apd on apd.quiz_date = ds.quiz_date
      where ds.pair_id = v_pair.id
    )
    select
      count(*) filter (where is_rev),
      count(*) filter (where quiz_date < v_today and not is_rev and partner_cnt > 0),
      count(*) filter (where quiz_date < v_today and not is_rev and (my_cnt > 0 or partner_cnt > 0)),
      count(*) filter (where quiz_date >= v_pair_start_date and quiz_date < v_today and is_my_done)
    into
      v_revealed_days,
      v_past_partner_only_days,
      v_past_any_partial_days,
      v_my_past_completed_days
    from day_summary;

    v_past_unanswered_days := greatest(0, (v_today - v_pair_start_date) - v_my_past_completed_days);
  end if;

  v_is_premium := v_paid_by_me or v_paid_by_partner;
  v_analyzable_days :=
    case
      when v_is_premium then v_revealed_days + v_past_any_partial_days
      else v_revealed_days
    end;

  if v_paid_by_me then
    v_active_sub := v_my_sub;
  elsif v_paid_by_partner then
    v_active_sub := v_partner_sub;
  else
    v_active_sub := v_my_sub;
  end if;

  if v_is_premium and v_pair.id is not null then
    select jsonb_build_object(
      'id', r.id,
      'locale', r.locale,
      'analyzed_days', r.analyzed_days,
      'analyzed_answers', r.analyzed_answers,
      'model_used', r.model_used,
      'created_at', r.created_at,
      'report', r.report_json
    )
    into v_latest_report
    from public.pair_ai_reports r
    where r.pair_id = v_pair.id
      and r.locale = v_target_locale
      and coalesce(r.report_json->>'reportType', 'compatibility') <> 'breakup_reflection'
    order by r.created_at desc
    limit 1;
  end if;

  return jsonb_build_object(
    'has_pair', v_pair.id is not null,
    'is_premium', v_is_premium,
    'paid_by_me', v_paid_by_me,
    'paid_by_partner', v_paid_by_partner,
    'status', coalesce(v_active_sub.status, 'inactive'),
    'product_id', v_active_sub.product_id,
    'expires_at', v_active_sub.expires_at,
    'will_renew', coalesce(v_active_sub.will_renew, false),
    'pair_start_date', v_pair_start_date,
    'revealed_days_count', v_revealed_days,
    'past_partner_only_days_count', v_past_partner_only_days,
    'past_unanswered_days_count', v_past_unanswered_days,
    'analyzable_days_count', v_analyzable_days,
    'latest_report', v_latest_report
  );
end;
$$;

revoke all on function public.get_pair_entitlement(text) from public, anon;
grant execute on function public.get_pair_entitlement(text) to authenticated;

-- ============================================================================
-- 11. delete_my_account ＆ cleanup_inactive_pairs の更新
-- ============================================================================

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- 本人専用の別れ振り返りレポートを確実に削除（パートナーが残るペアに孤立させない）
  delete from public.pair_ai_reports
  where generated_by = v_uid
    and coalesce(report_json->>'reportType', 'compatibility') = 'breakup_reflection';

  perform public.leave_pair();
  delete from public.answers where user_id = v_uid;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

create or replace function public.cleanup_inactive_pairs(p_inactive_days int default 180)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_pairs int := 0;
  v_cutoff timestamptz := now() - pg_catalog.make_interval(days => greatest(p_inactive_days, 30));
begin
  delete from public.pairs
  where last_active_at < v_cutoff;
  get diagnostics v_deleted_pairs = row_count;

  delete from public.pair_join_attempts
  where attempted_at < now() - interval '7 days';

  delete from public.action_rate_limits
  where created_at < now() - interval '2 days';

  delete from public.pair_relink_codes
  where expires_at < now() - interval '30 days'
     or (used_at is not null and used_at < now() - interval '30 days');

  delete from public.push_notification_logs
  where sent_at < now() - interval '90 days';

  delete from public.ai_report_usage_logs
  where created_at < now() - interval '90 days';

  begin
    delete from auth.users u
    where coalesce(u.is_anonymous, false) = true
      and coalesce(u.email, '') = ''
      and coalesce(u.last_sign_in_at, u.updated_at, u.created_at) < v_cutoff
      and not exists (
        select 1 from public.pair_members pm where pm.user_id = u.id
      )
      and not exists (
        select 1 from public.user_subscriptions us
        where us.user_id = u.id
          and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
      );
  exception when insufficient_privilege then
    null;
  end;

  return v_deleted_pairs;
end;
$$;

revoke all on function public.cleanup_inactive_pairs(int) from public, anon, authenticated;
