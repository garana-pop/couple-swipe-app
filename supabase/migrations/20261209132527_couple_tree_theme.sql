-- T-030: ふたりの木（100日成長・森コレクション＆プレミアム四季の木テーマ変更）
-- 対象: Supabase (PostgreSQL)
--
-- 主な変更:
--   1. pairs.tree_theme カラムを追加（'green' | 'sakura' | 'autumn' | 'winter'、既定値 'green'）
--   2. get_pair_state() の返却 JSONB に tree_theme を追加（既存フィールド完全互換）
--   3. update_pair_tree_theme(p_theme text) RPC を新設（ペア所属検証・プレミアム権限検証・レート制限付き）

-- ============================================================================
-- 1. pairs テーブルへ tree_theme カラム追加
-- ============================================================================

alter table public.pairs
  add column if not exists tree_theme text not null default 'green';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'pairs_tree_theme_check'
      and conrelid = 'public.pairs'::regclass
  ) then
    alter table public.pairs
      add constraint pairs_tree_theme_check
      check (tree_theme in ('green', 'sakura', 'autumn', 'winter'));
  end if;
end $$;

-- ============================================================================
-- 2. get_pair_state() に tree_theme を追加（既存セキュリティ仕様を維持）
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
      'today_date', (now() at time zone public.sanitize_timezone(v_my_tz, 'Asia/Tokyo'))::date,
      'pair_start_date', null,
      'is_premium', v_is_premium,
      'tree_theme', 'green'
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
    'is_premium', v_is_premium,
    'tree_theme', coalesce(v_pair.tree_theme, 'green')
  );
end;
$$;

revoke all on function public.get_pair_state() from public, anon;
grant execute on function public.get_pair_state() to authenticated;

-- ============================================================================
-- 3. update_pair_tree_theme(p_theme text) RPC 新設
-- ============================================================================

create or replace function public.update_pair_tree_theme(p_theme text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pair_id uuid;
  v_theme text := lower(trim(coalesce(p_theme, '')));
  v_is_premium boolean := false;
  v_allowed boolean := true;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_theme not in ('green', 'sakura', 'autumn', 'winter') then
    return jsonb_build_object('ok', false, 'error', 'INVALID_TREE_THEME');
  end if;

  select pm.pair_id into v_pair_id
  from public.pair_members pm
  where pm.user_id = v_uid
  limit 1;

  if v_pair_id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_IN_PAIR');
  end if;

  v_is_premium := public.is_pair_premium(v_pair_id);
  if v_theme <> 'green' and not v_is_premium then
    return jsonb_build_object('ok', false, 'error', 'PREMIUM_REQUIRED');
  end if;

  v_allowed := public.check_and_record_rate_limit('update_tree_theme', v_uid::text, 60, 20);
  if not v_allowed then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED');
  end if;

  update public.pairs
  set tree_theme = v_theme,
      last_active_at = now()
  where id = v_pair_id;

  return jsonb_build_object('ok', true, 'tree_theme', v_theme);
end;
$$;

revoke all on function public.update_pair_tree_theme(text) from public, anon;
grant execute on function public.update_pair_tree_theme(text) to authenticated;
