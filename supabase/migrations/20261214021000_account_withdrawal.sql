-- T-57. Only a live session with a recent server-issued email OTP may remove an account.
create function public.require_withdrawal_otp(expected_owner_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  claims jsonb := auth.jwt();
  current_epoch numeric := extract(epoch from clock_timestamp());
begin
  if uid is null or expected_owner_id is distinct from uid then
    raise exception using errcode='42501', message='delete_auth';
  end if;
  if not exists (select 1 from auth.users where id=uid) then
    raise exception using errcode='42501', message='withdrawal_completed';
  end if;
  if not exists (
    select 1 from auth.sessions s
    join auth.users u on u.id=s.user_id
    where s.user_id=uid and s.id::text=claims->>'session_id' and u.email_confirmed_at is not null
  ) or not exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(claims->'amr')='array' then claims->'amr' else '[]'::jsonb end
    ) method
    where method->>'method'='otp' and jsonb_typeof(method->'timestamp')='number'
      and (method->>'timestamp')::numeric between current_epoch - 300 and current_epoch + 5
  ) then
    raise exception using errcode='42501', message='withdrawal_reauth';
  end if;
end;
$$;
revoke all on function public.require_withdrawal_otp(uuid) from public, anon;
grant execute on function public.require_withdrawal_otp(uuid) to authenticated;

-- Supabase access tokens remain signed until expiry. A removed account no longer owns any paths.
create or replace function public.owns_recipe_photo_path(path text)
returns boolean language sql volatile strict security definer set search_path = ''
as $$
  select split_part(path, '/', 1) = auth.uid()::text and
    path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
    and exists (select 1 from auth.users where id=auth.uid());
$$;

create function public.withdraw_account(expected_owner_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or expected_owner_id is distinct from uid then
    raise exception using errcode='42501', message='delete_auth';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('family:' || uid::text, 0));
  if not exists (select 1 from auth.users where id=uid) then return; end if;
  perform public.require_withdrawal_otp(expected_owner_id);
  perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
  -- A new Storage upload cannot arrive between the emptiness check and Auth deletion.
  lock table storage.objects in share mode;
  perform public.delete_all_data(expected_owner_id);
  delete from auth.users where id=uid;
end;
$$;
revoke all on function public.withdraw_account(uuid) from public, anon;
grant execute on function public.withdraw_account(uuid) to authenticated;
