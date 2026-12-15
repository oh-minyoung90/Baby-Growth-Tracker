-- Dev regression. All fixtures are rolled back.
begin;
do $$
declare
  parent uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  first_id uuid;
  second_id uuid;
  foreign_child uuid;
  meal_id uuid;
  other_food uuid;
  backup jsonb;
begin
  insert into auth.users(id) values (parent), (outsider);
  perform set_config('request.jwt.claim.sub', parent::text, true);
  insert into public.children(owner_id, nickname, birth_date)
    values (parent,'첫째','2020-01-01') returning id into first_id;
  insert into public.body_measures(date,height_cm) values ('2025-01-01',85);
  if not exists(select 1 from public.body_measures where child_id=first_id) then
    raise exception 'legacy insert did not resolve first child';
  end if;
  perform public.seed_default_foods();
  backup := public.export_backup();
  begin
    perform public.import_backup(jsonb_set(backup,'{data,body_measures,0,height_cm}','999'::jsonb));
    raise exception 'invalid restore accepted';
  exception when invalid_parameter_value then null;
  end;
  if public.export_backup()->'data' <> backup->'data' then raise exception 'partial restore'; end if;
  perform public.import_backup(backup);
  if public.export_backup()->'data' <> backup->'data' then raise exception 'backup round trip'; end if;

  second_id := gen_random_uuid();
  perform public.register_sibling(second_id,first_id,'둘째','2021-01-01');
  perform public.register_sibling(second_id,first_id,'둘째','2021-01-01');
  if (select count(*) from public.children where owner_id=parent) <> 2 then
    raise exception 'unexpected family size after retry';
  end if;
  begin
    perform public.import_backup(backup);
    raise exception 'legacy restore replaced siblings';
  exception when invalid_parameter_value then null;
  end;
  insert into public.children(owner_id,nickname,birth_date) values
    (outsider,'별도 가족','2021-01-01') returning id into foreign_child;
  begin
    insert into public.body_measures(date,height_cm) values ('2025-01-02',85);
    raise exception 'ambiguous legacy write accepted';
  exception when cardinality_violation then null;
  end;
  insert into public.body_measures(child_id,date,height_cm) values (second_id,'2025-01-01',78);
  begin
    insert into public.body_measures(child_id,date,height_cm) values (foreign_child,'2025-01-01',78);
    set constraints all immediate;
    raise exception 'wrong owner accepted';
  exception when foreign_key_violation then null;
  end;
  if public.seed_default_foods_for_child(second_id) <> 0 then raise exception 'duplicate seed'; end if;
  select id into other_food from public.add_food_for_child(first_id,'검증음식','etc');
  meal_id := (public.save_meal_for_child(first_id, date=>'2025-01-01', meal_type=>'breakfast', eaten=>true,
    foods=>jsonb_build_array(jsonb_build_object('food_id',other_food)))->>'id')::uuid;
  perform public.copy_meal_entry(meal_id,'2025-01-02','breakfast');
  if not exists(select 1 from public.meal_entries where child_id=first_id and date='2025-01-02') then
    raise exception 'copy lost source child';
  end if;
  insert into public.meal_entries(child_id,date,meal_type,eaten)
    values (second_id,'2025-01-01','breakfast',true);
  if (select sum(eaten_count) from public.food_meal_counts_for_child(first_id)) is distinct from 1
    or exists(select 1 from public.food_meal_counts_for_child(second_id)) then
    raise exception 'sibling meal counts';
  end if;
  select id into strict other_food from public.foods where child_id=second_id and name='쌀';
  begin
    insert into public.meal_entry_foods(meal_entry_id,food_id,food_name,position)
      values (meal_id,other_food,'쌀',1);
    raise exception 'cross-child food accepted';
  exception when foreign_key_violation then null;
  end;
  insert into public.sleep_logs(child_id,date,bed_time)
    values (first_id,'2025-01-01','2025-01-01 21:00'),(second_id,'2025-01-01','2025-01-01 21:00');
  insert into public.milestones(child_id,date,type,title)
    values (first_id,'2025-01-01','word','엄마'),(second_id,'2025-01-01','word','엄마');
  set constraints all immediate;
end;
$$;
rollback;
