-- フェーズ3: 大規模スケール向け SQL クエリ高速化 ＆ インデックス最適化
-- 対象: Supabase (PostgreSQL)
--
-- 主な変更:
--   1. daily_sets 降順スキャン・週次クリーンアップ用の複合/単一インデックスを追加
--   2. get_pair_history: 全期間相関サブクエリ N+1 を廃止し、先にページング後、対象最大60日分のみ単一スキャン集計へ刷新（O(D*A) -> O(1)）
--   3. get_pair_entitlement: 4回の独立スキャン＋行ごと is_revealed() 呼出＋generate_series を単一 CTE 集計＋O(1) 差分計算へ刷新
--   4. get_pair_calendar_summary: answers 2回スキャンを単一 FILTER 集計 CTE へ統合＋期間絞り込み可能なオーバーロード追加

-- ============================================================================
-- 1. スケール向けインデックス追加
-- ============================================================================

create index if not exists idx_daily_sets_pair_date_desc
  on public.daily_sets (pair_id, quiz_date desc);

create index if not exists idx_pair_join_attempts_attempted_at
  on public.pair_join_attempts (attempted_at);

create index if not exists idx_push_notification_logs_sent_at
  on public.push_notification_logs (sent_at);

create index if not exists idx_ai_report_usage_logs_created_at
  on public.ai_report_usage_logs (created_at);

-- ============================================================================
-- 2. get_pair_history の N+1 解消（先に LIMIT/OFFSET -> 対象日のみ単一スキャン）
-- ============================================================================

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

  select count(*) into v_member_count
  from public.pair_members pm
  where pm.pair_id = v_pair_id;

  -- 今日だけ事前に公開状態を確認（1日分のみ）し、対象ページを先に LIMIT/OFFSET で確定させる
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
      and a.question_id = any(ps.question_ids)
  ),
  day_counts as (
    select
      pa.quiz_date,
      count(distinct pa.question_id) filter (where pa.user_id = v_uid) as my_answered_count,
      count(distinct pa.question_id) filter (where pa.user_id <> v_uid) as partner_answered_count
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
     and pa_partner.user_id <> v_uid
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

-- ============================================================================
-- 3. get_pair_calendar_summary の単一スキャン化 ＆ 期間絞り込みオーバーロード追加
-- ============================================================================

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

  select count(*) into v_member_count
  from public.pair_members pm
  where pm.pair_id = v_pair.id;

  v_pair_start_date := least(
    v_today,
    (v_pair.created_at at time zone coalesce(v_pair.timezone, 'Asia/Tokyo'))::date,
    coalesce(
      (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
      v_today
    )
  );

  -- answers を 1 回のスキャン＋FILTER で自分・相手同時に集計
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
      count(distinct a.question_id) filter (where a.user_id <> v_uid) as partner_cnt
    from public.answers a
    join target_sets ts on ts.quiz_date = a.quiz_date
    where a.pair_id = v_pair.id
      and (p_since_date is null or a.quiz_date >= p_since_date)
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

-- 既存0引数シグネチャを後方互換ラッパーとして維持
create or replace function public.get_pair_calendar_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.get_pair_calendar_summary(null::date);
$$;

revoke all on function public.get_pair_calendar_summary() from public, anon;
grant execute on function public.get_pair_calendar_summary() to authenticated;

-- ============================================================================
-- 4. get_pair_entitlement の単一スキャン CTE 化（4回スキャン＋generate_series 廃止）
-- ============================================================================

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

    select count(*) into v_member_count
    from public.pair_members pm
    where pm.pair_id = v_pair.id;

    v_pair_start_date := least(
      v_today,
      (v_pair.created_at at time zone coalesce(v_pair.timezone, 'Asia/Tokyo'))::date,
      coalesce(
        (select min(ds.quiz_date) from public.daily_sets ds where ds.pair_id = v_pair.id),
        v_today
      )
    );

    select us.* into v_partner_sub
    from public.pair_members pm
    join public.user_subscriptions us on us.user_id = pm.user_id
    where pm.pair_id = v_pair.id
      and pm.user_id <> v_uid
    limit 1;

    v_paid_by_partner :=
      v_partner_sub.user_id is not null
      and public.is_subscription_active(
        v_partner_sub.status,
        v_partner_sub.expires_at,
        v_partner_sub.will_renew
      );

    -- 全日数メトリクスを 1 回の answers 集計＋daily_sets 結合で同時算出（N+1 / generate_series 解消）
    with ans_per_day as (
      select
        a.quiz_date,
        count(distinct a.question_id) filter (where a.user_id = v_uid) as my_cnt,
        count(distinct a.question_id) filter (where a.user_id <> v_uid) as partner_cnt
      from public.answers a
      join public.daily_sets ds
        on ds.pair_id = a.pair_id
       and ds.quiz_date = a.quiz_date
      where a.pair_id = v_pair.id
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
