-- フェーズ1: セキュリティ強化マイグレーション (H-2, H-3, H-4, M-1, M-2, L-1)
-- 対象: Supabase (PostgreSQL)
--
-- 主な変更:
--   1. [H-3] public.profiles の直接 SELECT / INSERT / UPDATE 権限を剥奪（パートナーの expo_push_token 漏洩・直接PATCHによる制約回避を防止）＋ display_name 長さ・制御文字制約を追加
--   2. [H-2] AI レポート生成回数の永続利用ログテーブル（ai_report_usage_logs）と、pg_advisory_xact_lock によるアトミック予約/返還 RPC（reserve_ai_report_quota / release_ai_report_quota）を新設（並列TOCTOU・ペア再作成リセットを完全防止）
--   3. [H-4] user_subscriptions に last_event_timestamp_ms を追加（RevenueCat Webhook 遅延イベントによる古い状態への巻き戻りを防止）
--   4. [M-2] get_or_create_daily_set / get_or_create_past_daily_set で p_question_pool のホワイトリスト検証を強制（不正ID・巨大文字列によるペア破壊・DB汚染を防止）
--   5. [M-1] cleanup_inactive_pairs(180) を拡張し、180日超非アクティブな未ペア匿名ユーザー（auth.users）および古いログ類を実際に削除（account-deletion.html の仕様と一致）
--   6. [L-1] 初期マイグレーション由来 SECURITY DEFINER 関数の search_path を '' へ統一

-- ============================================================================
-- 1. [H-3] profiles の制約強化 ＆ 直接テーブルアクセス遮断（RPC 専用化）
-- ============================================================================

-- 既存データの制御文字・20文字超過を安全に正規化
update public.profiles
set display_name = coalesce(
  nullif(left(trim(regexp_replace(display_name, E'[\\x00-\\x1F\\x7F]+', ' ', 'g')), 20), ''),
  'あなた'
)
where display_name ~ E'[\\x00-\\x1F\\x7F]'
   or char_length(display_name) > 20
   or char_length(trim(display_name)) = 0;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'profiles_display_name_length_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_display_name_length_check
      check (char_length(trim(display_name)) between 1 and 20);
  end if;
end $$;

-- クライアントはすべて get_pair_state / upsert_profile / upsert_profile_locale / upsert_push_token 経由で操作するため
-- profiles テーブルへの直接アクセスを完全遮断する（パートナーの expo_push_token 閲覧および直接 UPDATE による制約バイパス防止）
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
drop policy if exists "profiles_insert_self" on public.profiles;
drop policy if exists "profiles_update_self" on public.profiles;

revoke all on table public.profiles from public, anon, authenticated;

-- 表示名サニタイズ用内部ヘルパー（制御文字・改行を除去して最大20文字）
create or replace function public.sanitize_display_name(
  p_raw text,
  p_fallback text default 'あなた'
)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_clean text;
begin
  v_clean := trim(pg_catalog.regexp_replace(coalesce(p_raw, ''), E'[\\x00-\\x1F\\x7F]+', ' ', 'g'));
  v_clean := pg_catalog.regexp_replace(v_clean, '\s{2,}', ' ', 'g');
  if v_clean = '' then
    return p_fallback;
  end if;
  return left(v_clean, 20);
end;
$$;

revoke all on function public.sanitize_display_name(text, text) from public, anon, authenticated;

-- ============================================================================
-- 2. [H-4] user_subscriptions に Webhook 順序検証用タイムスタンプを追加
-- ============================================================================

alter table public.user_subscriptions
  add column if not exists last_event_timestamp_ms bigint;

-- ============================================================================
-- 3. [H-2] AI レポート利用回数永続ログ ＆ アトミック枠予約・返還 RPC
--    - pair_id に外部キー制約を張らないことで、ペア解除（pairs 削除）による回数リセットを防止
--    - user_id 単位・pair_id 単位の両方で日次/月次上限を pg_advisory_xact_lock 下で原子的に判定
-- ============================================================================

create table if not exists public.ai_report_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pair_id uuid not null,
  report_mode text not null default 'compatibility'
    check (report_mode in ('compatibility', 'breakup_reflection')),
  locale text not null default 'ja',
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_report_usage_logs_user_created
  on public.ai_report_usage_logs (user_id, created_at desc);

create index if not exists idx_ai_report_usage_logs_pair_created
  on public.ai_report_usage_logs (pair_id, created_at desc);

alter table public.ai_report_usage_logs enable row level security;
revoke all on table public.ai_report_usage_logs from public, anon, authenticated;

-- 既存 pair_ai_reports（直近30日）から未移行レコードをべき等に初期バックフィル
insert into public.ai_report_usage_logs (id, user_id, pair_id, report_mode, locale, created_at)
select
  r.id,
  r.generated_by,
  r.pair_id,
  case
    when coalesce(r.report_json->>'reportType', 'compatibility') = 'breakup_reflection'
      then 'breakup_reflection'
    else 'compatibility'
  end,
  coalesce(r.locale, 'ja'),
  r.created_at
from public.pair_ai_reports r
where r.generated_by is not null
  and r.created_at >= now() - interval '30 days'
on conflict (id) do nothing;

-- Edge Function (service_role) 専用: アトミックに生成枠を予約する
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
  v_user_daily int := 0;
  v_pair_daily int := 0;
  v_user_monthly int := 0;
  v_pair_monthly int := 0;
  v_usage_id uuid;
begin
  if p_user_id is null or p_pair_id is null or p_today_date is null then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;

  -- デッドロック回避のため一定の順序（user -> pair）でトランザクション単位ロックを取得
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai_quota_user:' || p_user_id::text));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ai_quota_pair:' || p_pair_id::text));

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

  if v_user_daily >= p_daily_limit or v_pair_daily >= p_daily_limit then
    return jsonb_build_object(
      'ok', false,
      'error', 'DAILY_LIMIT_EXCEEDED',
      'limit', p_daily_limit
    );
  end if;

  if v_user_monthly >= p_monthly_limit or v_pair_monthly >= p_monthly_limit then
    return jsonb_build_object(
      'ok', false,
      'error', 'MONTHLY_LIMIT_EXCEEDED',
      'limit', p_monthly_limit
    );
  end if;

  insert into public.ai_report_usage_logs (user_id, pair_id, report_mode, locale)
  values (p_user_id, p_pair_id, v_mode, v_locale)
  returning id into v_usage_id;

  return jsonb_build_object(
    'ok', true,
    'usage_id', v_usage_id
  );
end;
$$;

revoke all on function public.reserve_ai_report_quota(uuid, uuid, date, text, text, text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_report_quota(uuid, uuid, date, text, text, text, int, int) to service_role;

-- Edge Function (service_role) 専用: Gemini 呼び出し失敗時などに予約枠を返還する
create or replace function public.release_ai_report_quota(p_usage_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_usage_id is null then
    return;
  end if;
  delete from public.ai_report_usage_logs
  where id = p_usage_id;
end;
$$;

revoke all on function public.release_ai_report_quota(uuid) from public, anon, authenticated;
grant execute on function public.release_ai_report_quota(uuid) to service_role;

-- ============================================================================
-- 4. [M-2] 同梱質問IDホワイトリスト検証ヘルパー ＆ 出題 RPC の安全性強化
-- ============================================================================

create or replace function public.is_valid_bundled_question_id(p_id text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select p_id is not null and p_id ~ '^q([1-9]|[1-9][0-9]|1[01][0-9]|120)$';
$$;

revoke all on function public.is_valid_bundled_question_id(text) from public, anon, authenticated;

create or replace function public.get_or_create_daily_set(p_question_pool text[])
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
    -- クライアント渡しのプールは同梱120問 (q1..q120) のみ許可し、サーバー管理の active な extra_questions と統合
    -- 仮に不正配列のみ渡された場合でも q1..q120 へ安全フォールバックする
    with valid_client_pool as (
      select distinct q_id
      from unnest(coalesce(p_question_pool, array[]::text[])) as q_id
      where public.is_valid_bundled_question_id(q_id)
    ),
    default_bundled_pool as (
      select ('q' || gs::text) as q_id
      from pg_catalog.generate_series(1, 120) as gs
    ),
    pool as (
      select q_id from valid_client_pool
      union
      select q_id from default_bundled_pool where not exists (select 1 from valid_client_pool)
      union
      select eq.id as q_id from public.extra_questions eq where eq.is_active = true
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
  p_question_pool text[]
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
    (v_pair.created_at at time zone coalesce(v_pair.timezone, 'Asia/Tokyo'))::date,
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

    with valid_client_pool as (
      select distinct q_id
      from unnest(coalesce(p_question_pool, array[]::text[])) as q_id
      where public.is_valid_bundled_question_id(q_id)
    ),
    default_bundled_pool as (
      select ('q' || gs::text) as q_id
      from pg_catalog.generate_series(1, 120) as gs
    ),
    pool as (
      select q_id from valid_client_pool
      union
      select q_id from default_bundled_pool where not exists (select 1 from valid_client_pool)
      union
      select eq.id as q_id from public.extra_questions eq where eq.is_active = true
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
-- 5. [L-1] 既存 SECURITY DEFINER 関数の search_path = '' 統一 ＋ display_name サニタイズ
-- ============================================================================

create or replace function public.today_in_pair_tz(p_pair_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (
    now() at time zone public.sanitize_timezone(
      (select timezone from public.pairs where id = p_pair_id),
      'Asia/Tokyo'
    )
  )::date;
$$;

create or replace function public.is_pair_member(p_pair_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pair_members pm
    where pm.pair_id = p_pair_id
      and pm.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_pair_premium(p_pair_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_pair_member(p_pair_id)
    and exists (
      select 1
      from public.pair_members pm
      join public.user_subscriptions us on us.user_id = pm.user_id
      where pm.pair_id = p_pair_id
        and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
    );
$$;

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

  select count(*)
    into v_completed_members
  from (
    select a.user_id
    from public.answers a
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

create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text := '';
  i int;
begin
  v_bytes := extensions.gen_random_bytes(8);
  for i in 0..7 loop
    v_code := v_code || substr(v_chars, (get_byte(v_bytes, i) % length(v_chars)) + 1, 1);
  end loop;
  return v_code;
end;
$$;

revoke all on function public.generate_invite_code() from public, anon, authenticated;

create or replace function public.upsert_profile(p_display_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  v_name := public.sanitize_display_name(p_display_name, 'あなた');

  insert into public.profiles (id, display_name, updated_at)
  values (v_uid, v_name, now())
  on conflict (id) do update
    set display_name = excluded.display_name,
        updated_at = now()
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.upsert_profile(text) from public, anon;
grant execute on function public.upsert_profile(text) to authenticated;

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

  if exists (select 1 from public.pair_members where user_id = v_uid) then
    raise exception 'ALREADY_IN_PAIR';
  end if;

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

create or replace function public.join_pair(p_invite_code text, p_display_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_code text;
  v_recent_attempts int;
  v_pair public.pairs;
  v_member_count int;
  v_relink public.pair_relink_codes;
  v_old_name text;
  v_req_name text;
  v_final_name text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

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

  insert into public.pair_join_attempts (user_id) values (v_uid);

  v_clean_code := upper(pg_catalog.regexp_replace(coalesce(p_invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_clean_code) < 6 then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  v_req_name := nullif(public.sanitize_display_name(p_display_name, ''), '');

  -- 1) 通常招待コード
  select * into v_pair
  from public.pairs
  where invite_code = v_clean_code
  for update;

  if v_pair.id is not null then
    insert into public.profiles (id, display_name)
    values (v_uid, coalesce(v_req_name, 'あなた'))
    on conflict (id) do update
      set display_name = coalesce(v_req_name, public.profiles.display_name),
          updated_at = now();

    if v_pair.invite_expires_at < now() then
      raise exception 'INVITE_CODE_EXPIRED';
    end if;

    select count(*) into v_member_count
    from public.pair_members
    where pair_id = v_pair.id;

    if v_member_count >= 2 then
      raise exception 'PAIR_IS_FULL';
    end if;

    insert into public.pair_members (pair_id, user_id)
    values (v_pair.id, v_uid);

    update public.pairs
    set last_active_at = now()
    where id = v_pair.id;

    return jsonb_build_object(
      'pair_id', v_pair.id,
      'invite_code', v_pair.invite_code,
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
    raise exception 'INVITE_CODE_NOT_FOUND';
  end if;

  if v_relink.used_at is not null then
    raise exception 'RELINK_CODE_USED';
  end if;

  if v_relink.expires_at < now() then
    raise exception 'RELINK_CODE_EXPIRED';
  end if;

  if v_relink.issued_by_user_id = v_uid then
    raise exception 'CANNOT_RELINK_SELF';
  end if;

  select * into v_pair
  from public.pairs
  where id = v_relink.pair_id
  for update;

  if v_pair.id is null then
    raise exception 'RELINK_PAIR_CHANGED';
  end if;

  if not exists (
    select 1 from public.pair_members
    where pair_id = v_pair.id and user_id = v_relink.issued_by_user_id
  ) or not exists (
    select 1 from public.pair_members
    where pair_id = v_pair.id and user_id = v_relink.target_user_id
  ) then
    raise exception 'RELINK_PAIR_CHANGED';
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
    and generated_by = v_relink.target_user_id;

  update public.pair_members
  set user_id = v_uid
  where pair_id = v_pair.id
    and user_id = v_relink.target_user_id;

  update public.pairs
  set last_active_at = now()
  where id = v_pair.id;

  return jsonb_build_object(
    'pair_id', v_pair.id,
    'invite_code', v_pair.invite_code,
    'timezone', v_pair.timezone,
    'relinked', true
  );
end;
$$;

revoke all on function public.join_pair(text, text) from public, anon;
grant execute on function public.join_pair(text, text) to authenticated;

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

  delete from public.pair_members
  where user_id = v_uid;

  select count(*) into v_remaining
  from public.pair_members
  where pair_id = v_pair_id;

  if v_remaining = 0 then
    delete from public.pairs where id = v_pair_id;
  end if;
end;
$$;

revoke all on function public.leave_pair() from public, anon;
grant execute on function public.leave_pair() to authenticated;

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

  select exists (
    select 1 from public.pair_members
    where pair_id = v_pair_id and user_id <> v_uid
  ) into v_partner_connected;

  select question_ids into v_question_ids
  from public.daily_sets
  where pair_id = v_pair_id and quiz_date = v_date;

  v_total := coalesce(array_length(v_question_ids, 1), 0);

  if v_total > 0 then
    select
      count(distinct question_id) filter (where user_id = v_uid),
      count(distinct question_id) filter (where user_id <> v_uid)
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

create or replace function public.upsert_push_token(p_expo_push_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  v_token := nullif(trim(coalesce(p_expo_push_token, '')), '');

  if v_token is not null and v_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,128}\]$' then
    raise exception 'INVALID_EXPO_PUSH_TOKEN';
  end if;

  insert into public.profiles (id, expo_push_token, updated_at)
  values (v_uid, v_token, now())
  on conflict (id) do update
    set expo_push_token = excluded.expo_push_token,
        updated_at = now();
end;
$$;

revoke all on function public.upsert_push_token(text) from public, anon;
grant execute on function public.upsert_push_token(text) to authenticated;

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
  v_cutoff date;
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

  v_cutoff := coalesce(p_before_date, public.today_in_pair_tz(v_pair_id));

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
      and a_partner.user_id <> v_uid
      and a_partner.quiz_date < v_cutoff
      and a_partner.question_id = any(p_question_ids)
      and public.can_view_partner_answers(v_pair_id, a_partner.quiz_date)
    order by a_partner.question_id, a_partner.quiz_date desc
  ) sub;

  return v_result;
end;
$$;

revoke all on function public.get_past_question_history(text[], date) from public, anon;
grant execute on function public.get_past_question_history(text[], date) to authenticated;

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

  perform public.leave_pair();
  delete from public.answers where user_id = v_uid;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ============================================================================
-- 6. [M-1] 180日非アクティブペア ＆ 未連携匿名アカウント ＆ 古いログ類の定期自動削除
--    （既存の pg_cron ジョブ cleanup-inactive-pairs-weekly から毎週自動実行）
-- ============================================================================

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
  -- 1. 長期間非アクティブなペア本体を削除（pair_members / daily_sets / answers / pair_ai_reports 等は CASCADE）
  delete from public.pairs
  where last_active_at < v_cutoff;
  get diagnostics v_deleted_pairs = row_count;

  -- 2. 運用・レート制限ログの不要レコードを定期整理（DB 容量 500MB 保護）
  delete from public.pair_join_attempts
  where attempted_at < now() - interval '7 days';

  delete from public.pair_relink_codes
  where expires_at < now() - interval '30 days'
     or (used_at is not null and used_at < now() - interval '30 days');

  delete from public.push_notification_logs
  where sent_at < now() - interval '90 days';

  delete from public.ai_report_usage_logs
  where created_at < now() - interval '90 days';

  -- 3. [M-1] 最終利用から p_inactive_days 日超の未連携・未ペア匿名アカウントを完全削除
  --    （Google 連携済み・アクティブペア所属中・有効サブスク保有中のアカウントは除外）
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
    -- 実行ロールに auth.users 削除権限が無い環境でも前半のクリーンアップを継続成功させる
    null;
  end;

  return v_deleted_pairs;
end;
$$;

revoke all on function public.cleanup_inactive_pairs(int) from public, anon, authenticated;

-- ============================================================================
-- 7. Supabase 自動生成イベントトリガー関数 rls_auto_enable() の不要な公開実行権限を剥奪
--    （Supabase Security Advisor の anon_security_definer_function_executable 警告を解消）
-- ============================================================================

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
