-- T-57: v4 backup, old format protection, collisions, and rollback with synthetic accounts.
begin;
set local jit = off;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  recipe uuid := gen_random_uuid();
  first_meal uuid;
  second_meal uuid;
  first_food uuid;
  second_food uuid;
  legacy jsonb;
  family jsonb;
  restored jsonb;
  bad jsonb;
begin
  insert into auth.users(id) values (owner_a), (owner_b);
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.children(id, nickname, birth_date) values (first_id, '첫째', '2020-01-01');
  legacy := public.export_backup();
  perform public.import_backup(legacy);
  if public.export_backup()->'data' <> legacy->'data' then raise exception 'legacy round trip'; end if;

  perform public.register_sibling(second_id, first_id, '둘째', '2021-01-01');
  first_food := (public.add_food_for_child(first_id, '쌀', 'grain')).id;
  select id into second_food from public.foods where child_id = second_id and name = '쌀';
  perform public.save_recipe(recipe, '공용 레시피',
    ingredients=>jsonb_build_array(jsonb_build_object('food_id', first_food, 'name', '쌀')),
    steps=>'[]', create_new=>true);
  first_meal := (public.save_meal_for_child(first_id, date=>'2025-01-01', meal_type=>'breakfast',
    eaten=>true, foods=>jsonb_build_array(jsonb_build_object('food_id',first_food)),
    recipes=>jsonb_build_array(jsonb_build_object('recipe_id',recipe)))->>'id')::uuid;
  second_meal := (public.save_meal_for_child(second_id, date=>'2025-01-01', meal_type=>'breakfast',
    eaten=>true, foods=>jsonb_build_array(jsonb_build_object('food_id',second_food)),
    recipes=>jsonb_build_array(jsonb_build_object('recipe_id',recipe)))->>'id')::uuid;
  insert into public.body_measures(child_id, date, height_cm)
    values (first_id, '2025-01-01', 101), (second_id, '2025-01-01', 92);
  insert into public.milestones(child_id, date, title, type)
    values (first_id, '2025-01-01', '엄마', 'word'), (second_id, '2025-01-01', '엄마', 'word');
  insert into public.sleep_logs(child_id, date, bed_time)
    values (first_id, '2025-01-01', '2025-01-01 22:00'), (second_id, '2025-01-01', '2025-01-01 20:00');
  insert into public.preparation_tasks(name) values ('가족 일정');
  insert into public.shopping_items(name) values ('가족 준비물');

  family := public.export_family_backup();
  if family->>'schema_version' <> '4' or jsonb_array_length(family->'data'->'children') <> 2 then
    raise exception 'missing family export';
  end if;
  begin
    perform public.import_backup(legacy);
    raise exception 'legacy restore replaced a family';
  exception when invalid_parameter_value then
    if sqlerrm <> 'backup_multiple_children' then raise; end if;
  end;
  begin
    perform public.export_backup();
    raise exception 'legacy export lost child relationships';
  exception when invalid_parameter_value then
    if sqlerrm <> 'backup_multiple_children' then raise; end if;
  end;
  begin
    perform public.restore_confirmed_backup(family, owner_b);
    raise exception 'restore used a different account than the confirmation';
  exception when insufficient_privilege then
    if sqlerrm <> 'backup_account_changed' then raise; end if;
  end;
  perform public.restore_confirmed_backup(family, owner_a);
  set constraints all immediate;
  set constraints all deferred;
  if public.export_family_backup()->'data' <> family->'data' then raise exception 'family round trip'; end if;

  bad := jsonb_set(family, '{data,body_measures,0,child_id}', to_jsonb(gen_random_uuid()));
  begin
    perform public.import_backup(bad);
    raise exception 'unknown child accepted';
  exception when invalid_parameter_value then null;
  end;
  bad := jsonb_set(family, '{data,meal_entry_foods,0,food_id}',
    to_jsonb(case family->'data'->'meal_entry_foods'->0->>'meal_entry_id'
      when first_meal::text then second_food else first_food end));
  begin
    perform public.import_backup(bad);
    raise exception 'cross-child meal link accepted';
  exception when invalid_parameter_value then null;
  end;
  if public.export_family_backup()->'data' <> family->'data' then raise exception 'invalid restore changed records'; end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  perform public.import_backup(family);
  set constraints all immediate;
  set constraints all deferred;
  restored := public.export_family_backup();
  if jsonb_array_length(restored->'data'->'children') <> 2
    or jsonb_array_length(restored->'data'->'meal_entries') <> 2
    or jsonb_array_length(restored->'data'->'preparation_tasks') <> 1
    or jsonb_array_length(restored->'data'->'shopping_items') <> 1
    or exists (select 1 from public.children where owner_id=owner_b and id in (first_id, second_id))
    or (select count(*) from public.meal_entry_recipes er join public.recipes r on r.id=er.recipe_id
      where er.owner_id=owner_b and r.owner_id=owner_b) <> 2
    or (select count(*) from public.meal_entry_foods ef
      join public.foods f on f.id=ef.food_id
      join public.meal_entries e on e.id=ef.meal_entry_id
      where ef.owner_id=owner_b and f.owner_id=owner_b and e.owner_id=owner_b and f.child_id=e.child_id) <> 2 then
    raise exception 'target family links were not remapped';
  end if;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  if public.export_family_backup()->'data' <> family->'data' then raise exception 'source account changed'; end if;
end;
$$;
rollback;
