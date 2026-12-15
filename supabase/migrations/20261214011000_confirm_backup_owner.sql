-- Bind the restore confirmation to the account that opened the file.
create function public.restore_confirmed_backup(payload jsonb, expected_owner_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from expected_owner_id then
    raise exception using errcode='42501', message='backup_account_changed';
  end if;
  perform public.import_backup(payload);
end;
$$;
revoke all on function public.restore_confirmed_backup(jsonb, uuid) from public, anon;
grant execute on function public.restore_confirmed_backup(jsonb, uuid) to authenticated;
