-- ふたり専用カスタム質問（プレミアム限定・公開日予約）＆ Google Play UGC 対応マイグレーション
-- 対象: Supabase (PostgreSQL)
--
-- 主な追加・変更内容:
--   1. profiles へ UGC 規約同意情報（ugc_terms_version, ugc_terms_accepted_at）を追加
--   2. 新規テーブル作成（すべて RLS 有効化 ＆ authenticated 直接操作権限を剥奪し SECURITY DEFINER RPC 専用）:
--      - pair_custom_questions（1ペア累計有効200問上限、タイトル1..50文字、4択各1..24文字、公開日 scheduled_date）
--      - pair_custom_answers（公開日到来後に双方同じタイミングで回答、UPDATE/DELETE 禁止、双方完了まで秘密ロック）
--      - pair_custom_question_hides（ユーザー個人の非表示管理）
--      - custom_question_usage_logs（1人1日3問/30日30問・サブスク単位1日6問/30日60問の厳格クォータ、削除しても枠不変）
--      - ugc_reports（アプリ内通報ログ＋通報時点スナップショット）
--      - user_blocks（パートナーブロック関係）
--   3. RPC 追加:
--      - accept_ugc_terms
--      - create_pair_custom_question
--      - answer_pair_custom_question
--      - delete_pair_custom_question
--      - hide_pair_custom_question
--      - report_pair_custom_question
--      - get_pair_custom_questions_since（日付跨ぎ公開検知付き低Egress差分同期）
--      - leave_pair_and_block
--   4. 既存 RPC 更新:
--      - join_pair（ブロック中ユーザーの参加拒否、再連携時のカスタム質問・回答付け替え、元パートナーデータ残存判定強化）
--      - delete_my_account（カスタム回答の確実削除、usage_logs は ON DELETE SET NULL で30日枠維持）
--      - cleanup_inactive_pairs（35日超 usage_logs・90日超削除トゥームストーン・180日超解決済み通報の定期掃除）

-- ============================================================================
-- 1. profiles 拡張（UGC 規約同意記録）
-- ============================================================================

alter table public.profiles
  add column if not exists ugc_terms_version text,
  add column if not exists ugc_terms_accepted_at timestamptz;

-- ============================================================================
-- 2. 入力サニタイズ・バリデーション内部ヘルパー
-- ============================================================================

create or replace function public.sanitize_custom_text(p_text text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(
        coalesce(p_text, ''),
        U&'[\0001-\001F\007F\200B-\200F\202A-\202E\FEFF]+',
        ' ',
        'g'
      ),
      '\s{2,}',
      ' ',
      'g'
    )
  );
$$;

revoke all on function public.sanitize_custom_text(text) from public, anon, authenticated;

create or replace function public.contains_disallowed_link_or_contact(p_text text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(p_text, '') ~* '(https?://|www\.|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b(line\.me|t\.me|bit\.ly|tinyurl\.com|x\.com|twitter\.com|instagram\.com)/)';
$$;

revoke all on function public.contains_disallowed_link_or_contact(text) from public, anon, authenticated;

create or replace function public.is_valid_custom_choices(p_choices jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_key_count int;
  v_dir text;
  v_val text;
begin
  if p_choices is null or pg_catalog.jsonb_typeof(p_choices) <> 'object' then
    return false;
  end if;

  select count(*) into v_key_count
  from pg_catalog.jsonb_object_keys(p_choices);

  if v_key_count <> 4 then
    return false;
  end if;

  foreach v_dir in array array['UP', 'DOWN', 'LEFT', 'RIGHT'] loop
    if not (p_choices ? v_dir) then
      return false;
    end if;
    if pg_catalog.jsonb_typeof(p_choices -> v_dir) <> 'string' then
      return false;
    end if;
    v_val := public.sanitize_custom_text(p_choices ->> v_dir);
    if pg_catalog.char_length(v_val) < 1 or pg_catalog.char_length(v_val) > 24 then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

revoke all on function public.is_valid_custom_choices(jsonb) from public, anon, authenticated;

create or replace function public.max_custom_scheduled_date(p_today date)
returns date
language sql
immutable
security invoker
set search_path = ''
as $$
  select (pg_catalog.date_trunc('month', p_today::timestamp) + interval '2 months - 1 day')::date;
$$;

revoke all on function public.max_custom_scheduled_date(date) from public, anon, authenticated;

-- ============================================================================
-- 3. 新規テーブル定義 ＆ RLS（直接アクセス全面遮断）
-- ============================================================================

create table if not exists public.pair_custom_questions (
  id uuid primary key default gen_random_uuid(),
  pair_id uuid not null references public.pairs(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  category_key text not null check (
    category_key in (
      'lifestyle',
      'holidays',
      'anniversary',
      'food',
      'communication',
      'affection',
      'money_future',
      'travel',
      'relationship',
      'other'
    )
  ),
  title text not null,
  choices jsonb not null,
  match_rule text not null default 'exact' check (match_rule in ('exact', 'mirror_up_down')),
  scheduled_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  constraint pair_custom_questions_title_len_chk
    check (deleted_at is not null or (pg_catalog.char_length(title) between 1 and 50)),
  constraint pair_custom_questions_choices_chk
    check (deleted_at is not null or public.is_valid_custom_choices(choices))
);

create index if not exists idx_pair_custom_questions_pair_updated
  on public.pair_custom_questions (pair_id, updated_at desc);

create index if not exists idx_pair_custom_questions_pair_scheduled
  on public.pair_custom_questions (pair_id, scheduled_date desc)
  where deleted_at is null;

create index if not exists idx_pair_custom_questions_deleted_at
  on public.pair_custom_questions (deleted_at)
  where deleted_at is not null;

alter table public.pair_custom_questions enable row level security;
revoke all on table public.pair_custom_questions from public, anon, authenticated;

create table if not exists public.pair_custom_answers (
  question_id uuid not null references public.pair_custom_questions(id) on delete cascade,
  pair_id uuid not null references public.pairs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('UP', 'DOWN', 'LEFT', 'RIGHT')),
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

create index if not exists idx_pair_custom_answers_pair_created
  on public.pair_custom_answers (pair_id, created_at desc);

create index if not exists idx_pair_custom_answers_user_id
  on public.pair_custom_answers (user_id);

alter table public.pair_custom_answers enable row level security;
revoke all on table public.pair_custom_answers from public, anon, authenticated;

create table if not exists public.pair_custom_question_hides (
  question_id uuid not null references public.pair_custom_questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

create index if not exists idx_pair_custom_question_hides_user
  on public.pair_custom_question_hides (user_id);

alter table public.pair_custom_question_hides enable row level security;
revoke all on table public.pair_custom_question_hides from public, anon, authenticated;

create table if not exists public.custom_question_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  pair_id uuid not null,
  payer_user_id uuid references auth.users(id) on delete set null,
  subscription_key_hash text,
  created_at timestamptz not null default now()
);

create index if not exists idx_custom_q_usage_user_created
  on public.custom_question_usage_logs (user_id, created_at desc)
  where user_id is not null;

create index if not exists idx_custom_q_usage_subhash_created
  on public.custom_question_usage_logs (subscription_key_hash, created_at desc)
  where subscription_key_hash is not null;

create index if not exists idx_custom_q_usage_created
  on public.custom_question_usage_logs (created_at);

alter table public.custom_question_usage_logs enable row level security;
revoke all on table public.custom_question_usage_logs from public, anon, authenticated;

create table if not exists public.ugc_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references auth.users(id) on delete set null,
  pair_id uuid not null,
  target_question_id uuid references public.pair_custom_questions(id) on delete set null,
  reason_code text not null check (reason_code in ('harassment', 'hate', 'sexual', 'violence', 'spam', 'other')),
  detail text not null default '' check (pg_catalog.char_length(detail) <= 300),
  content_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ugc_reports_target_question
  on public.ugc_reports (target_question_id)
  where target_question_id is not null;

create index if not exists idx_ugc_reports_status_created
  on public.ugc_reports (status, created_at);

alter table public.ugc_reports enable row level security;
revoke all on table public.ugc_reports from public, anon, authenticated;

create table if not exists public.user_blocks (
  blocker_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  constraint user_blocks_not_self_chk check (blocker_user_id <> blocked_user_id)
);

create index if not exists idx_user_blocks_blocked
  on public.user_blocks (blocked_user_id);

alter table public.user_blocks enable row level security;
revoke all on table public.user_blocks from public, anon, authenticated;

-- ============================================================================
-- 4. クォータ集計内部ヘルパー
-- ============================================================================

create or replace function public.get_custom_question_quota_summary(
  p_uid uuid,
  p_pair_id uuid,
  p_today date,
  p_pair_tz text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := public.sanitize_timezone(p_pair_tz, 'Asia/Tokyo');
  v_window_start timestamptz := now() - interval '30 days';
  v_payer_uid uuid;
  v_payer_rc_id text;
  v_sub_hash text;
  v_user_daily int := 0;
  v_user_monthly int := 0;
  v_sub_daily int := 0;
  v_sub_monthly int := 0;
  v_pair_active int := 0;
  v_daily_limit constant int := 3;
  v_monthly_limit constant int := 30;
  v_sub_daily_limit constant int := 6;
  v_sub_monthly_limit constant int := 60;
  v_pair_active_limit constant int := 200;
  v_effective_daily_rem int;
  v_effective_monthly_rem int;
begin
  select
    us.user_id,
    nullif(pg_catalog.btrim(coalesce(us.revenuecat_app_user_id, '')), '')
  into v_payer_uid, v_payer_rc_id
  from public.pair_members pm
  join public.user_subscriptions us on us.user_id = pm.user_id
  where pm.pair_id = p_pair_id
    and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  order by (case when us.user_id = p_uid then 0 else 1 end), us.updated_at desc
  limit 1;

  if v_payer_uid is null then
    v_payer_uid := p_uid;
  end if;

  v_sub_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(v_payer_rc_id, v_payer_uid::text), 'UTF8')),
    'hex'
  );

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today),
    count(*)
  into v_user_daily, v_user_monthly
  from public.custom_question_usage_logs
  where user_id = p_uid
    and created_at >= v_window_start;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = p_today),
    count(*)
  into v_sub_daily, v_sub_monthly
  from public.custom_question_usage_logs
  where subscription_key_hash = v_sub_hash
    and created_at >= v_window_start;

  select count(*)
  into v_pair_active
  from public.pair_custom_questions
  where pair_id = p_pair_id
    and deleted_at is null;

  v_effective_daily_rem := greatest(
    0,
    least(v_daily_limit - v_user_daily, v_sub_daily_limit - v_sub_daily)
  );
  v_effective_monthly_rem := greatest(
    0,
    least(v_monthly_limit - v_user_monthly, v_sub_monthly_limit - v_sub_monthly)
  );

  return jsonb_build_object(
    'daily_used', greatest(v_user_daily, v_daily_limit - v_effective_daily_rem),
    'daily_limit', v_daily_limit,
    'daily_remaining', v_effective_daily_rem,
    'monthly_used', greatest(v_user_monthly, v_monthly_limit - v_effective_monthly_rem),
    'monthly_limit', v_monthly_limit,
    'monthly_remaining', v_effective_monthly_rem,
    'pair_active_count', v_pair_active,
    'pair_active_limit', v_pair_active_limit
  );
end;
$$;

revoke all on function public.get_custom_question_quota_summary(uuid, uuid, date, text) from public, anon, authenticated;

-- ============================================================================
-- 5. クライアント公開 RPC 群
-- ============================================================================

-- 5-1. UGC ガイドライン・利用規約同意
create or replace function public.accept_ugc_terms(p_version text default '2026-12')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ver text := left(public.sanitize_custom_text(coalesce(p_version, '2026-12')), 32);
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_ver = '' then
    v_ver := '2026-12';
  end if;

  insert into public.profiles (id, ugc_terms_version, ugc_terms_accepted_at, updated_at)
  values (v_uid, v_ver, v_now, v_now)
  on conflict (id) do update
    set ugc_terms_version = excluded.ugc_terms_version,
        ugc_terms_accepted_at = excluded.ugc_terms_accepted_at,
        updated_at = v_now;

  return jsonb_build_object(
    'ok', true,
    'ugc_terms_version', v_ver,
    'ugc_terms_accepted_at', v_now
  );
end;
$$;

revoke all on function public.accept_ugc_terms(text) from public, anon;
grant execute on function public.accept_ugc_terms(text) to authenticated;

-- 5-2. カスタム質問作成（公開日予約：今日〜来月末、編集不可、作成時回答なし）
create or replace function public.create_pair_custom_question(
  p_category_key text,
  p_title text,
  p_choices jsonb,
  p_match_rule text default 'exact',
  p_scheduled_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_partner_id uuid;
  v_tz text;
  v_today date;
  v_max_date date;
  v_scheduled date;
  v_ugc_ver text;
  v_category text := public.sanitize_custom_text(p_category_key);
  v_title text := public.sanitize_custom_text(p_title);
  v_rule text := case when p_match_rule = 'mirror_up_down' then 'mirror_up_down' else 'exact' end;
  v_up text;
  v_down text;
  v_left text;
  v_right text;
  v_clean_choices jsonb;
  v_payer_uid uuid;
  v_payer_rc_id text;
  v_sub_hash text;
  v_lock_key int;
  v_window_start timestamptz := now() - interval '30 days';
  v_pair_active int := 0;
  v_user_daily int := 0;
  v_user_monthly int := 0;
  v_sub_daily int := 0;
  v_sub_monthly int := 0;
  v_inserted public.pair_custom_questions;
  v_quota jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  select pm.user_id into v_partner_id
  from public.pair_members pm
  where pm.pair_id = v_pair.id
    and pm.user_id <> v_uid
  limit 1;

  if v_partner_id is null then
    return jsonb_build_object('ok', false, 'error', 'PARTNER_NOT_CONNECTED');
  end if;

  if not public.is_pair_premium(v_pair.id) then
    return jsonb_build_object('ok', false, 'error', 'PREMIUM_REQUIRED');
  end if;

  select ugc_terms_version into v_ugc_ver
  from public.profiles
  where id = v_uid;

  if v_ugc_ver is null or pg_catalog.btrim(v_ugc_ver) = '' then
    return jsonb_build_object('ok', false, 'error', 'UGC_TERMS_REQUIRED');
  end if;

  v_tz := public.sanitize_timezone(v_pair.timezone, 'Asia/Tokyo');
  v_today := public.today_in_pair_tz(v_pair.id);
  v_max_date := public.max_custom_scheduled_date(v_today);
  v_scheduled := coalesce(p_scheduled_date, v_today);

  if v_scheduled < v_today or v_scheduled > v_max_date then
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_SCHEDULED_DATE',
      'today_date', v_today,
      'max_scheduled_date', v_max_date
    );
  end if;

  if v_category not in (
    'lifestyle', 'holidays', 'anniversary', 'food', 'communication',
    'affection', 'money_future', 'travel', 'relationship', 'other'
  ) then
    v_category := 'other';
  end if;

  if pg_catalog.char_length(v_title) < 1 or pg_catalog.char_length(v_title) > 50 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_TITLE_LENGTH');
  end if;

  if public.contains_disallowed_link_or_contact(v_title) then
    return jsonb_build_object('ok', false, 'error', 'INVALID_CONTENT_URL_NOT_ALLOWED');
  end if;

  if p_choices is null or pg_catalog.jsonb_typeof(p_choices) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'INVALID_CHOICES');
  end if;

  v_up := public.sanitize_custom_text(p_choices ->> 'UP');
  v_down := public.sanitize_custom_text(p_choices ->> 'DOWN');
  v_left := public.sanitize_custom_text(p_choices ->> 'LEFT');
  v_right := public.sanitize_custom_text(p_choices ->> 'RIGHT');

  if pg_catalog.char_length(v_up) < 1 or pg_catalog.char_length(v_up) > 24
     or pg_catalog.char_length(v_down) < 1 or pg_catalog.char_length(v_down) > 24
     or pg_catalog.char_length(v_left) < 1 or pg_catalog.char_length(v_left) > 24
     or pg_catalog.char_length(v_right) < 1 or pg_catalog.char_length(v_right) > 24
  then
    return jsonb_build_object('ok', false, 'error', 'INVALID_CHOICES');
  end if;

  if public.contains_disallowed_link_or_contact(v_up)
     or public.contains_disallowed_link_or_contact(v_down)
     or public.contains_disallowed_link_or_contact(v_left)
     or public.contains_disallowed_link_or_contact(v_right)
  then
    return jsonb_build_object('ok', false, 'error', 'INVALID_CONTENT_URL_NOT_ALLOWED');
  end if;

  v_clean_choices := jsonb_build_object(
    'UP', v_up,
    'DOWN', v_down,
    'LEFT', v_left,
    'RIGHT', v_right
  );

  -- ペア内の有効課金者を特定しサブスク識別子ハッシュを算出
  select
    us.user_id,
    nullif(pg_catalog.btrim(coalesce(us.revenuecat_app_user_id, '')), '')
  into v_payer_uid, v_payer_rc_id
  from public.pair_members pm
  join public.user_subscriptions us on us.user_id = pm.user_id
  where pm.pair_id = v_pair.id
    and public.is_subscription_active(us.status, us.expires_at, us.will_renew)
  order by (case when us.user_id = v_uid then 0 else 1 end), us.updated_at desc
  limit 1;

  if v_payer_uid is null then
    v_payer_uid := v_uid;
  end if;

  v_sub_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(v_payer_rc_id, v_payer_uid::text), 'UTF8')),
    'hex'
  );

  -- デッドロック回避のためロックキー昇順で排他ロック取得（並列連打 TOCTOU 完全防止）
  for v_lock_key in
    select distinct pg_catalog.hashtext(k) as lk
    from unnest(array[
      'custom_q_pair:' || v_pair.id::text,
      'custom_q_user:' || v_uid::text,
      'custom_q_sub:' || v_sub_hash
    ]) as k
    order by lk asc
  loop
    perform pg_catalog.pg_advisory_xact_lock(v_lock_key);
  end loop;

  -- 1) 累計有効上限（1ペア200問・削除すれば空き枠復活）
  select count(*) into v_pair_active
  from public.pair_custom_questions
  where pair_id = v_pair.id
    and deleted_at is null;

  if v_pair_active >= 200 then
    return jsonb_build_object('ok', false, 'error', 'CUSTOM_Q_PAIR_LIMIT_EXCEEDED');
  end if;

  -- 2) 日次・月次作成枠（削除しても復活しない永続ログ基準）
  select
    count(*) filter (where (created_at at time zone v_tz)::date = v_today),
    count(*)
  into v_user_daily, v_user_monthly
  from public.custom_question_usage_logs
  where user_id = v_uid
    and created_at >= v_window_start;

  select
    count(*) filter (where (created_at at time zone v_tz)::date = v_today),
    count(*)
  into v_sub_daily, v_sub_monthly
  from public.custom_question_usage_logs
  where subscription_key_hash = v_sub_hash
    and created_at >= v_window_start;

  if v_user_daily >= 3 or v_sub_daily >= 6 then
    return jsonb_build_object('ok', false, 'error', 'CUSTOM_Q_DAILY_LIMIT_EXCEEDED');
  end if;

  if v_user_monthly >= 30 or v_sub_monthly >= 60 then
    return jsonb_build_object('ok', false, 'error', 'CUSTOM_Q_MONTHLY_LIMIT_EXCEEDED');
  end if;

  insert into public.pair_custom_questions (
    pair_id,
    created_by,
    category_key,
    title,
    choices,
    match_rule,
    scheduled_date
  )
  values (
    v_pair.id,
    v_uid,
    v_category,
    v_title,
    v_clean_choices,
    v_rule,
    v_scheduled
  )
  returning * into v_inserted;

  insert into public.custom_question_usage_logs (
    user_id,
    pair_id,
    payer_user_id,
    subscription_key_hash
  )
  values (
    v_uid,
    v_pair.id,
    v_payer_uid,
    v_sub_hash
  );

  update public.pairs
  set last_active_at = now()
  where id = v_pair.id;

  v_quota := public.get_custom_question_quota_summary(v_uid, v_pair.id, v_today, v_tz);

  return jsonb_build_object(
    'ok', true,
    'question', jsonb_build_object(
      'id', v_inserted.id,
      'pair_id', v_inserted.pair_id,
      'created_by', v_inserted.created_by,
      'is_mine', true,
      'category_key', v_inserted.category_key,
      'title', v_inserted.title,
      'choices', v_inserted.choices,
      'match_rule', v_inserted.match_rule,
      'scheduled_date', v_inserted.scheduled_date,
      'created_at', v_inserted.created_at,
      'updated_at', v_inserted.updated_at,
      'deleted', false,
      'my_answer', null,
      'partner_answer', null,
      'partner_answered', false,
      'is_revealed', false
    ),
    'quota', v_quota,
    'today_date', v_today,
    'max_scheduled_date', v_max_date
  );
end;
$$;

revoke all on function public.create_pair_custom_question(text, text, jsonb, text, date) from public, anon;
grant execute on function public.create_pair_custom_question(text, text, jsonb, text, date) to authenticated;

-- 5-3. カスタム質問への回答（公開日到来後のみ可・作成者も相手も同じタイミング）
create or replace function public.answer_pair_custom_question(
  p_question_id uuid,
  p_direction text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_partner_id uuid;
  v_today date;
  v_q public.pair_custom_questions;
  v_partner_dir text;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_direction not in ('UP', 'DOWN', 'LEFT', 'RIGHT') then
    return jsonb_build_object('ok', false, 'error', 'INVALID_DIRECTION');
  end if;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  if not public.is_pair_premium(v_pair.id) then
    return jsonb_build_object('ok', false, 'error', 'PREMIUM_REQUIRED');
  end if;

  select * into v_q
  from public.pair_custom_questions
  where id = p_question_id
    and pair_id = v_pair.id
    and deleted_at is null
  for update;

  if v_q.id is null then
    return jsonb_build_object('ok', false, 'error', 'QUESTION_NOT_FOUND');
  end if;

  v_today := public.today_in_pair_tz(v_pair.id);
  if v_q.scheduled_date > v_today then
    return jsonb_build_object('ok', false, 'error', 'CUSTOM_Q_NOT_YET_AVAILABLE');
  end if;

  if exists (
    select 1
    from public.pair_custom_answers
    where question_id = v_q.id
      and user_id = v_uid
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_ANSWERED');
  end if;

  insert into public.pair_custom_answers (question_id, pair_id, user_id, direction, created_at)
  values (v_q.id, v_pair.id, v_uid, p_direction, v_now);

  -- 相手端末が差分同期で回答状態の変化を検知できるよう updated_at を更新
  update public.pair_custom_questions
  set updated_at = v_now
  where id = v_q.id;

  update public.pairs
  set last_active_at = v_now
  where id = v_pair.id;

  select pm.user_id into v_partner_id
  from public.pair_members pm
  where pm.pair_id = v_pair.id
    and pm.user_id <> v_uid
  limit 1;

  if v_partner_id is not null then
    select a.direction into v_partner_dir
    from public.pair_custom_answers a
    where a.question_id = v_q.id
      and a.user_id = v_partner_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'question', jsonb_build_object(
      'id', v_q.id,
      'pair_id', v_q.pair_id,
      'created_by', v_q.created_by,
      'is_mine', (v_q.created_by = v_uid),
      'category_key', v_q.category_key,
      'title', v_q.title,
      'choices', v_q.choices,
      'match_rule', v_q.match_rule,
      'scheduled_date', v_q.scheduled_date,
      'created_at', v_q.created_at,
      'updated_at', v_now,
      'deleted', false,
      'my_answer', p_direction,
      'partner_answer', v_partner_dir,
      'partner_answered', (v_partner_dir is not null),
      'is_revealed', (v_partner_dir is not null)
    )
  );
end;
$$;

revoke all on function public.answer_pair_custom_question(uuid, text) from public, anon;
grant execute on function public.answer_pair_custom_question(uuid, text) to authenticated;

-- 5-4. カスタム質問の削除（解約後も可・本文即時スクラブ＋トゥームストーン・作成枠は戻らない）
create or replace function public.delete_pair_custom_question(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair public.pairs;
  v_member_count int := 0;
  v_q public.pair_custom_questions;
  v_now timestamptz := now();
  v_today date;
  v_quota jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  select count(*) into v_member_count
  from public.pair_members
  where pair_id = v_pair.id;

  select * into v_q
  from public.pair_custom_questions
  where id = p_question_id
    and pair_id = v_pair.id
    and deleted_at is null
  for update;

  if v_q.id is null then
    return jsonb_build_object('ok', false, 'error', 'QUESTION_NOT_FOUND');
  end if;

  -- 作成者本人、または相手離脱後の残存1人ペアのみ削除可（相手作成の質問を勝手に消すトラブル防止）
  if v_q.created_by <> v_uid and v_member_count >= 2 then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN_DELETE');
  end if;

  delete from public.pair_custom_answers
  where question_id = v_q.id;

  update public.pair_custom_questions
  set title = '',
      choices = '{}'::jsonb,
      deleted_at = v_now,
      deleted_by = v_uid,
      updated_at = v_now
  where id = v_q.id;

  v_today := public.today_in_pair_tz(v_pair.id);
  v_quota := public.get_custom_question_quota_summary(v_uid, v_pair.id, v_today, v_pair.timezone);

  return jsonb_build_object(
    'ok', true,
    'deleted_id', v_q.id,
    'updated_at', v_now,
    'quota', v_quota
  );
end;
$$;

revoke all on function public.delete_pair_custom_question(uuid) from public, anon;
grant execute on function public.delete_pair_custom_question(uuid) to authenticated;

-- 5-5. カスタム質問の非表示（自分側のみ・解約後も可）
create or replace function public.hide_pair_custom_question(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_today date;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  v_today := public.today_in_pair_tz(v_pair_id);

  if not exists (
    select 1
    from public.pair_custom_questions q
    where q.id = p_question_id
      and q.pair_id = v_pair_id
      and q.deleted_at is null
      and (q.created_by = v_uid or q.scheduled_date <= v_today)
  ) then
    return jsonb_build_object('ok', false, 'error', 'QUESTION_NOT_FOUND');
  end if;

  insert into public.pair_custom_question_hides (question_id, user_id)
  values (p_question_id, v_uid)
  on conflict (question_id, user_id) do nothing;

  return jsonb_build_object('ok', true, 'hidden_id', p_question_id);
end;
$$;

revoke all on function public.hide_pair_custom_question(uuid) from public, anon;
grant execute on function public.hide_pair_custom_question(uuid) to authenticated;

-- 5-6. アプリ内 UGC 通報（レート制限付き・スナップショット保存＋即時非表示）
create or replace function public.report_pair_custom_question(
  p_question_id uuid,
  p_reason_code text,
  p_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_today date;
  v_q public.pair_custom_questions;
  v_reason text := public.sanitize_custom_text(p_reason_code);
  v_detail text := left(public.sanitize_custom_text(coalesce(p_detail, '')), 300);
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_reason not in ('harassment', 'hate', 'sexual', 'violence', 'spam', 'other') then
    v_reason := 'other';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  if not public.check_and_record_rate_limit('ugc_report', v_uid::text, 86400, 10) then
    return jsonb_build_object('ok', false, 'error', 'REPORT_RATE_LIMITED');
  end if;

  v_today := public.today_in_pair_tz(v_pair_id);

  select * into v_q
  from public.pair_custom_questions
  where id = p_question_id
    and pair_id = v_pair_id
    and deleted_at is null
    and (created_by = v_uid or scheduled_date <= v_today);

  if v_q.id is null then
    return jsonb_build_object('ok', false, 'error', 'QUESTION_NOT_FOUND');
  end if;

  insert into public.ugc_reports (
    reporter_user_id,
    pair_id,
    target_question_id,
    reason_code,
    detail,
    content_snapshot
  )
  values (
    v_uid,
    v_pair_id,
    v_q.id,
    v_reason,
    v_detail,
    jsonb_build_object(
      'category_key', v_q.category_key,
      'title', v_q.title,
      'choices', v_q.choices,
      'scheduled_date', v_q.scheduled_date,
      'created_by', v_q.created_by
    )
  );

  insert into public.pair_custom_question_hides (question_id, user_id)
  values (v_q.id, v_uid)
  on conflict (question_id, user_id) do nothing;

  return jsonb_build_object('ok', true, 'reported_id', v_q.id);
end;
$$;

revoke all on function public.report_pair_custom_question(uuid, text, text) from public, anon;
grant execute on function public.report_pair_custom_question(uuid, text, text) to authenticated;

-- 5-7. 低 Egress 差分同期 RPC（公開日前秘匿 ＆ 日付跨ぎ公開自動検知）
create or replace function public.get_pair_custom_questions_since(
  p_since timestamptz default null,
  p_last_synced_date date default null
)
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
  v_max_date date;
  v_ugc_ver text;
  v_quota jsonb;
  v_questions jsonb := '[]'::jsonb;
  v_server_time timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select ugc_terms_version into v_ugc_ver
  from public.profiles
  where id = v_uid;

  select p.* into v_pair
  from public.pair_members pm
  join public.pairs p on p.id = pm.pair_id
  where pm.user_id = v_uid;

  if v_pair.id is null then
    return jsonb_build_object(
      'has_pair', false,
      'server_time', v_server_time,
      'today_date', (v_server_time at time zone 'Asia/Tokyo')::date,
      'max_scheduled_date', public.max_custom_scheduled_date((v_server_time at time zone 'Asia/Tokyo')::date),
      'ugc_terms_version', v_ugc_ver,
      'quota', null,
      'questions', '[]'::jsonb
    );
  end if;

  v_today := public.today_in_pair_tz(v_pair.id);
  v_max_date := public.max_custom_scheduled_date(v_today);

  select pm.user_id into v_partner_id
  from public.pair_members pm
  where pm.pair_id = v_pair.id
    and pm.user_id <> v_uid
  limit 1;

  v_quota := public.get_custom_question_quota_summary(v_uid, v_pair.id, v_today, v_pair.timezone);

  with visible_q as (
    select q.*
    from public.pair_custom_questions q
    where q.pair_id = v_pair.id
      -- 公開日到来前の相手作成質問は絶対に返さない（サプライズ保護・覗き見防止）
      and (q.created_by = v_uid or q.scheduled_date <= v_today)
      -- 自分が非表示にした質問は返さない
      and not exists (
        select 1
        from public.pair_custom_question_hides h
        where h.question_id = q.id
          and h.user_id = v_uid
      )
      -- 初回（p_since IS NULL）は削除済みを除外して有効全件、差分同期時は更新分 or 日付跨ぎ公開到来分のみ
      and (
        (p_since is null and q.deleted_at is null)
        or (
          p_since is not null
          and (
            q.updated_at > p_since
            or (
              q.deleted_at is null
              and p_last_synced_date is not null
              and p_last_synced_date < v_today
              and q.scheduled_date > p_last_synced_date
              and q.scheduled_date <= v_today
            )
          )
        )
      )
  )
  select coalesce(jsonb_agg(
    case
      when q.deleted_at is not null then
        jsonb_build_object(
          'id', q.id,
          'deleted', true,
          'updated_at', q.updated_at
        )
      else
        jsonb_build_object(
          'id', q.id,
          'pair_id', q.pair_id,
          'created_by', q.created_by,
          'is_mine', (q.created_by = v_uid),
          'category_key', q.category_key,
          'title', q.title,
          'choices', q.choices,
          'match_rule', q.match_rule,
          'scheduled_date', q.scheduled_date,
          'created_at', q.created_at,
          'updated_at', q.updated_at,
          'deleted', false,
          'my_answer', a_me.direction,
          'partner_answer', case
            when a_me.direction is not null and a_partner.direction is not null
              then a_partner.direction
            else null
          end,
          'partner_answered', (a_partner.direction is not null),
          'is_revealed', (a_me.direction is not null and a_partner.direction is not null)
        )
    end
    order by q.scheduled_date desc, q.created_at desc
  ), '[]'::jsonb)
  into v_questions
  from visible_q q
  left join public.pair_custom_answers a_me
    on a_me.question_id = q.id
   and a_me.user_id = v_uid
  left join public.pair_custom_answers a_partner
    on a_partner.question_id = q.id
   and v_partner_id is not null
   and a_partner.user_id = v_partner_id;

  return jsonb_build_object(
    'has_pair', true,
    'pair_id', v_pair.id,
    'server_time', v_server_time,
    'today_date', v_today,
    'max_scheduled_date', v_max_date,
    'ugc_terms_version', v_ugc_ver,
    'quota', v_quota,
    'questions', v_questions
  );
end;
$$;

revoke all on function public.get_pair_custom_questions_since(timestamptz, date) from public, anon;
grant execute on function public.get_pair_custom_questions_since(timestamptz, date) to authenticated;

-- 5-8. パートナーをブロックしてペア解除（Google Play UGC 必須要件対応）
create or replace function public.leave_pair_and_block()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_partner_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select pair_id into v_pair_id
  from public.pair_members
  where user_id = v_uid;

  if v_pair_id is not null then
    select user_id into v_partner_id
    from public.pair_members
    where pair_id = v_pair_id
      and user_id <> v_uid
    limit 1;

    if v_partner_id is not null and v_partner_id <> v_uid then
      insert into public.user_blocks (blocker_user_id, blocked_user_id)
      values (v_uid, v_partner_id)
      on conflict (blocker_user_id, blocked_user_id) do nothing;
    end if;
  end if;

  perform public.leave_pair();

  return jsonb_build_object(
    'ok', true,
    'blocked', (v_partner_id is not null)
  );
end;
$$;

revoke all on function public.leave_pair_and_block() from public, anon;
grant execute on function public.leave_pair_and_block() to authenticated;

-- ============================================================================
-- 6. 既存 RPC の連動更新（join_pair / delete_my_account / cleanup_inactive_pairs）
-- ============================================================================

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

    -- ブロック関係にある相手との再連携・参加を拒否
    if exists (
      select 1
      from public.pair_members pm
      join public.user_blocks ub
        on (ub.blocker_user_id = pm.user_id and ub.blocked_user_id = v_uid)
        or (ub.blocker_user_id = v_uid and ub.blocked_user_id = pm.user_id)
      where pm.pair_id = v_pair.id
    ) then
      return jsonb_build_object('ok', false, 'error', 'PAIR_JOIN_BLOCKED');
    end if;

    -- 既に退会済み元パートナーの回答履歴（通常回答・カスタム回答）が残っているペアへの新規第三者参加を禁止
    if exists (
      select 1
      from public.answers a
      where a.pair_id = v_pair.id
        and a.user_id not in (
          select pm.user_id
          from public.pair_members pm
          where pm.pair_id = v_pair.id
        )
    ) or exists (
      select 1
      from public.pair_custom_answers ca
      where ca.pair_id = v_pair.id
        and ca.user_id not in (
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

  update public.pair_custom_questions
  set created_by = v_uid
  where pair_id = v_pair.id
    and created_by = v_relink.target_user_id;

  update public.pair_custom_answers
  set user_id = v_uid
  where pair_id = v_pair.id
    and user_id = v_relink.target_user_id;

  update public.pair_custom_question_hides
  set user_id = v_uid
  where user_id = v_relink.target_user_id
    and question_id in (
      select id from public.pair_custom_questions where pair_id = v_pair.id
    );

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

  delete from public.pair_ai_reports
  where generated_by = v_uid
    and coalesce(report_json->>'reportType', 'compatibility') = 'breakup_reflection';

  perform public.leave_pair();
  delete from public.pair_custom_answers where user_id = v_uid;
  delete from public.pair_custom_question_hides where user_id = v_uid;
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

  -- カスタム質問の作成枠ログは35日超を自動削除（30日ウィンドウ判定のみに使用）
  delete from public.custom_question_usage_logs
  where created_at < now() - interval '35 days';

  -- 論理削除トゥームストーンは90日後に物理削除
  delete from public.pair_custom_questions
  where deleted_at is not null
    and deleted_at < now() - interval '90 days';

  -- 解決済み UGC 通報ログは180日後に物理削除
  delete from public.ugc_reports
  where status = 'resolved'
    and created_at < now() - interval '180 days';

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
