-- 同梱質問を 120 問 (q1..q120) から 180 問 (q1..q180) へ拡張
-- 対象: Supabase (PostgreSQL)
--
-- 適用タイミング注意:
--   旧クライアント (v1.0.1 以前) には q121..q180 の文言が同梱されていないため、
--   v1.0.2（q121..q180 同梱版）の配信および generate-ai-report 再デプロイと合わせて適用すること。

-- ============================================================================
-- 1. 同梱質問IDホワイトリスト検証ヘルパーを q1..q180 に拡張
-- ============================================================================

create or replace function public.is_valid_bundled_question_id(p_id text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select p_id is not null and p_id ~ '^q([1-9]|[1-9][0-9]|1[0-7][0-9]|180)$';
$$;

revoke all on function public.is_valid_bundled_question_id(text) from public, anon, authenticated;

-- ============================================================================
-- 2. 当日出題 RPC のサーバー権威プールを q1..q180 に拡張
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
    -- p_question_pool は後方互換引数としてのみ受け取り、出題プールは常にサーバー権威（同梱 q1..q180 + 有効な extra_questions）を使用
    with pool as (
      select ('q' || gs::text) as q_id
      from pg_catalog.generate_series(1, 180) as gs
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

-- ============================================================================
-- 3. 過去日オンデマンド出題 RPC のサーバー権威プールを q1..q180 に拡張
-- ============================================================================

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
      from pg_catalog.generate_series(1, 180) as gs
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
