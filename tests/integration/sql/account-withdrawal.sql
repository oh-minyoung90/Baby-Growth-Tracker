-- Synthetic callers and sessions only. Everything is rolled back.
begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  fresh_session uuid := gen_random_uuid();
  other_session uuid := gen_random_uuid();
  account_path text := owner_a::text || '/' || gen_random_uuid()::text || '.jpg';
  current_epoch bigint := floor(extract(epoch from now()));
  claim_set jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at) values
    (owner_a,owner_a::text || '@example.test',now()), (owner_b,owner_b::text || '@example.test',now());
  insert into auth.sessions(id,user_id,created_at,updated_at) values
    (fresh_session,owner_a,now(),now()), (other_session,owner_a,now(),now());
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  perform public.register_first_child('다른 계정','2021-01-01');
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  perform public.register_first_child('탈퇴할 계정','2022-01-01');
  claim_set := jsonb_build_object('sub',owner_a,'session_id',fresh_session,
    'amr',jsonb_build_array(jsonb_build_object('method','otp','timestamp',current_epoch - 600)));
  perform set_config('request.jwt.claims',claim_set::text,true);
  begin
    perform public.withdraw_account(owner_a);
    raise exception 'expired OTP accepted';
  exception when insufficient_privilege then
    if sqlerrm <> 'withdrawal_reauth' then raise; end if;
  end;

  claim_set := jsonb_set(claim_set,'{amr,0,timestamp}',to_jsonb(current_epoch));
  perform set_config('request.jwt.claims',claim_set::text,true);
  begin
    perform public.withdraw_account(owner_b);
    raise exception 'other account selected';
  exception when insufficient_privilege then
    if sqlerrm <> 'delete_auth' then raise; end if;
  end;
  if not public.owns_recipe_photo_path(account_path) then raise exception 'existing account lost access'; end if;
  perform public.require_withdrawal_otp(owner_a);
  perform public.withdraw_account(owner_a);
  perform public.withdraw_account(owner_a);

  if exists(select 1 from auth.users where id=owner_a)
    or exists(select 1 from public.children where owner_id=owner_a)
    or not exists(select 1 from public.children where owner_id=owner_b)
    or exists(select 1 from auth.sessions where id in (fresh_session,other_session))
    or public.owns_recipe_photo_path(account_path)
  then raise exception 'withdrawal failed to isolate or remove the account'; end if;
end;
$$;
rollback;
