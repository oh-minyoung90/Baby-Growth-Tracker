-- Dev rollback regression for versioned meal writes.
begin;
do $$
declare
  owner uuid := gen_random_uuid();
  child uuid;
  meal uuid;
  sleep uuid;
  previous timestamptz;
  current_version timestamptz;
begin
  insert into auth.users(id) values (owner);
  perform set_config('request.jwt.claim.sub',owner::text,true);
  child := (public.register_first_child('테스트','2020-01-01')).id;
  meal := (public.save_meal_for_child(child,date=>'2025-01-01',meal_type=>'breakfast',menu_name=>'처음')->>'id')::uuid;
  select updated_at into previous from public.meal_entries where id=meal;
  perform public.save_meal_for_child_versioned(child,meal,previous,'2025-01-01','breakfast',false,'[]','[]',menu_name=>'먼저 저장');
  select updated_at into current_version from public.meal_entries where id=meal;
  if current_version <= previous then raise exception 'version did not advance'; end if;
  begin
    perform public.set_meal_status_versioned(child,meal,previous,'eaten');
    raise exception 'stale status accepted';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.delete_meal_entry_versioned(child,meal,previous);
    raise exception 'stale delete accepted';
  exception when sqlstate 'PT409' then null;
  end;
  if not exists (select 1 from public.meal_entries where id=meal and menu_name='먼저 저장' and not eaten) then
    raise exception 'first write was overwritten';
  end if;
  perform public.delete_meal_entry_versioned(child,meal,current_version);

  insert into public.sleep_logs(child_id,date,bed_time)
  values (child,'2025-01-01','2025-01-01 21:00') returning id,updated_at into sleep,previous;
  update public.sleep_logs set memo='먼저 저장'
  where id=sleep and updated_at=previous returning updated_at into current_version;
  if current_version <= previous then raise exception 'sleep version did not advance'; end if;
  update public.sleep_logs set memo='이전 버전'
  where id=sleep and updated_at=previous;
  if found then raise exception 'stale sleep edit accepted'; end if;
end;
$$;
rollback;
