-- T-077: セキュリティ監査対応マイグレーション
--   1. answers SELECT RLS の pair_members 直接参照による 42501 エラーを非公開スキーマ private の SECURITY DEFINER 関数で解消
--   2. 相手主導のパートナー再連携コード（席上書き乗っ取り経路）を完全廃止し、本人の Google 連携引き継ぎへ一本化

-- ============================================================================
-- 1. 非公開ヘルパースキーマ private と answers SELECT RLS の権限エラー修正
-- ============================================================================

create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

-- PostgREST からは公開されない private スキーマに配置し、かつ内部で呼び出し元ユーザーのペア所属 (auth.uid()) を必ず検証
create or replace function private.is_current_pair_member(
  p_pair_id uuid,
  p_member_user_id uuid
)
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
      where pm.pair_id = p_pair_id
        and pm.user_id = p_member_user_id
    );
$$;

revoke all on function private.is_current_pair_member(uuid, uuid) from public, anon;
grant execute on function private.is_current_pair_member(uuid, uuid) to authenticated, service_role;

alter policy "answers_select_self_or_revealed"
  on public.answers
  using (
    user_id = (select auth.uid())
    or (
      public.can_view_partner_answers(pair_id, quiz_date)
      and private.is_current_pair_member(pair_id, user_id)
    )
  );

-- ============================================================================
-- 2. 相手主導のパートナー再連携コード（席上書き）の完全廃止
-- ============================================================================

-- 未使用の再連携コードが残っていれば即座にすべて失効
update public.pair_relink_codes
set expires_at = now() - interval '1 second'
where used_at is null
  and expires_at > now();

-- 旧バージョンのクライアントから呼ばれた場合でも新規コードは一切発行せず、既存の多言語Google復元案内へ誘導
create or replace function public.issue_pair_relink_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  raise exception 'RELINK_USE_GOOGLE_SIGNIN';
end;
$$;

revoke all on function public.issue_pair_relink_code() from public, anon;
grant execute on function public.issue_pair_relink_code() to authenticated;

-- join_pair から再連携コードによる相手枠の上書き処理を完全に削除（空き枠のある通常招待コードのみ受付）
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
  v_req_name text;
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

  -- 通常のワンタイム招待コード（空き枠のあるペアへの参加のみ）
  select * into v_pair
  from public.pairs
  where invite_code = v_clean_code
  for update;

  if v_pair.id is null then
    return jsonb_build_object('ok', false, 'error', 'INVITE_CODE_NOT_FOUND');
  end if;

  if v_pair.invite_expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'INVITE_CODE_EXPIRED');
  end if;

  select count(*) into v_member_count
  from public.pair_members
  where pair_id = v_pair.id;

  if v_member_count >= 2 then
    return jsonb_build_object('ok', false, 'error', 'PAIR_IS_FULL');
  end if;

  -- ブロック関係にある相手との参加を拒否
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
end;
$$;

revoke all on function public.join_pair(text, text) from public, anon;
grant execute on function public.join_pair(text, text) to authenticated;
