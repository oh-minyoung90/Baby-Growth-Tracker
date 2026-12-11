-- Registration and legacy single-child restore share the same account lock.
alter table public.children drop constraint children_owner_id_key;
create index children_owner_created_idx on public.children(owner_id, created_at, id);

create or replace function public.register_first_child(
  p_nickname text, p_birth_date date, p_profile_photo text default null
) returns public.children language plpgsql security invoker set search_path = '' as $$
declare c public.children;
begin
  perform pg_advisory_xact_lock(hashtextextended('family:' || auth.uid()::text, 0));
  if exists(select 1 from public.children where owner_id=auth.uid()) then
    raise exception using errcode='23505', message='first_child_exists';
  end if;
  insert into public.children(nickname,birth_date,profile_photo)
    values(p_nickname,p_birth_date,p_profile_photo) returning * into c;
  perform public.seed_default_foods_for_child(c.id);
  return c;
end;
$$;

-- A form keeps its request UUID when retrying a lost response.
create function public.register_sibling(
  p_id uuid, p_existing_child uuid, p_nickname text, p_birth_date date, p_profile_photo text default null
) returns public.children language plpgsql security invoker set search_path = '' as $$
declare c public.children;
begin
  perform pg_advisory_xact_lock(hashtextextended('family:' || auth.uid()::text, 0));
  if not exists(select 1 from public.children where id=p_existing_child and owner_id=auth.uid()) then
    raise exception using errcode='23503', message='existing_child_required';
  end if;
  select * into c from public.children where id=p_id and owner_id=auth.uid();
  if found then return c; end if;
  insert into public.children(id,nickname,birth_date,profile_photo)
    values(p_id,p_nickname,p_birth_date,p_profile_photo) returning * into c;
  perform public.seed_default_foods_for_child(c.id);
  return c;
end;
$$;
revoke all on function public.register_sibling(uuid,uuid,text,date,text) from public,anon;
grant execute on function public.register_sibling(uuid,uuid,text,date,text) to authenticated;

-- v1-v3 replaces the entire family and cannot represent siblings (T-57).
alter function public.import_backup(jsonb) rename to import_single_child_backup;
revoke all on function public.import_single_child_backup(jsonb) from public,anon,authenticated;
create function public.import_backup(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('family:' || auth.uid()::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('meal:' || auth.uid()::text, 0));
  lock table public.children in share row exclusive mode;
  if (select count(*) from public.children where owner_id=auth.uid()) > 1 then
    raise exception using errcode='22023',message='backup_multiple_children';
  end if;
  perform public.import_single_child_backup(payload);
end;
$$;
revoke all on function public.import_backup(jsonb) from public,anon;
grant execute on function public.import_backup(jsonb) to authenticated;
