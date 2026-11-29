-- 課金自動更新時の Webhook 到着遅延（1〜5分程度）による一時的なロック発生を防止
-- 対象: Supabase (PostgreSQL)

-- ============================================================================
-- 1. サブスクリプション有効判定ヘルパー
--    - status が active / grace_period で、有効期限内なら有効
--    - 自動更新ON (will_renew = true) かつ未失効ステータスであれば、
--      ストア更新〜Webhook反映の遅延対策として 10 分間の猶予バッファを許容
--      （解約・返金・明示的失効では will_renew=false / status=expired のため即座に無効）
-- ============================================================================

create or replace function public.is_subscription_active(
  p_status text,
  p_expires_at timestamptz,
  p_will_renew boolean
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p_status in ('active', 'grace_period')
    and (
      p_expires_at is null
      or p_expires_at > now()
      or (coalesce(p_will_renew, false) and p_expires_at + interval '10 minutes' > now())
    );
$$;

revoke all on function public.is_subscription_active(text, timestamptz, boolean) from public, anon, authenticated;

-- ============================================================================
-- 2. is_pair_premium をヘルパー利用に更新
-- ============================================================================

create or replace function public.is_pair_premium(p_pair_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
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

revoke all on function public.is_pair_premium(uuid) from public, anon;
grant execute on function public.is_pair_premium(uuid) to authenticated;

-- ============================================================================
-- 3. get_pair_state（未ペア分岐）をヘルパー利用に更新
-- ============================================================================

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
      'today_date', (now() AT TIME ZONE public.sanitize_timezone(v_my_tz, 'Asia/Tokyo'))::date,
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
    (v_pair.created_at AT TIME ZONE coalesce(v_pair.timezone, 'Asia/Tokyo'))::date,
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
    'invite_code', v_pair.invite_code,
    'invite_expires_at', v_pair.invite_expires_at,
    'today_date', v_today,
    'pair_start_date', v_pair_start_date,
    'is_premium', v_is_premium
  );
end;
$$;

revoke all on function public.get_pair_state() from public, anon;
grant execute on function public.get_pair_state() to authenticated;

-- ============================================================================
-- 4. get_pair_entitlement(p_locale text) をヘルパー利用に更新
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
  v_my_sub public.user_subscriptions;
  v_partner_sub public.user_subscriptions;
  v_active_sub public.user_subscriptions;
  v_paid_by_me boolean := false;
  v_paid_by_partner boolean := false;
  v_is_premium boolean := false;
  v_revealed_days int := 0;
  v_past_partner_only_days int := 0;
  v_past_any_partial_days int := 0;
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
    v_pair_start_date := least(
      v_today,
      (v_pair.created_at AT TIME ZONE coalesce(v_pair.timezone, 'Asia/Tokyo'))::date,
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

    select count(*) into v_revealed_days
    from public.daily_sets ds
    where ds.pair_id = v_pair.id
      and public.is_revealed(ds.pair_id, ds.quiz_date);

    select count(*) into v_past_partner_only_days
    from public.daily_sets ds
    where ds.pair_id = v_pair.id
      and ds.quiz_date < v_today
      and not public.is_revealed(ds.pair_id, ds.quiz_date)
      and exists (
        select 1
        from public.answers a
        where a.pair_id = ds.pair_id
          and a.quiz_date = ds.quiz_date
          and a.user_id <> v_uid
          and a.question_id = any(ds.question_ids)
      );

    select count(*) into v_past_any_partial_days
    from public.daily_sets ds
    where ds.pair_id = v_pair.id
      and ds.quiz_date < v_today
      and not public.is_revealed(ds.pair_id, ds.quiz_date)
      and exists (
        select 1
        from public.answers a
        where a.pair_id = ds.pair_id
          and a.quiz_date = ds.quiz_date
          and a.question_id = any(ds.question_ids)
      );

    with my_completed_dates as (
      select ds.quiz_date
      from public.daily_sets ds
      join public.answers a
        on a.pair_id = ds.pair_id
       and a.quiz_date = ds.quiz_date
       and a.user_id = v_uid
       and a.question_id = any(ds.question_ids)
      where ds.pair_id = v_pair.id
        and ds.quiz_date < v_today
        and coalesce(array_length(ds.question_ids, 1), 0) > 0
      group by ds.quiz_date, ds.question_ids
      having count(distinct a.question_id) >= array_length(ds.question_ids, 1)
    )
    select count(*)
    into v_past_unanswered_days
    from pg_catalog.generate_series(0, (v_today - v_pair_start_date) - 1) as gs(off)
    where not exists (
      select 1
      from my_completed_dates m
      where m.quiz_date = v_pair_start_date + gs.off
    );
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
