begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  foreign_child uuid := gen_random_uuid();
  shared_recipe uuid := gen_random_uuid();
  shared_photo uuid := gen_random_uuid();
  first_food uuid;
  second_food uuid;
  first_meal uuid;
  next_id uuid;
  shared_only jsonb;
begin
  insert into auth.users(id) values (owner_a), (owner_b);
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  insert into public.children(id,nickname,birth_date) values(foreign_child,'다른 계정','2020-01-01');
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  insert into public.children(id,nickname,birth_date)
    values(first_id,'첫째','2020-01-01'),(second_id,'둘째','2021-01-01');
  first_food := (public.add_food_for_child(first_id,'쌀','grain')).id;
  second_food := (public.add_food_for_child(second_id,'쌀','grain')).id;
  insert into public.photos(id,storage_path) values(shared_photo,owner_a::text || '/' || shared_photo::text || '.jpg');
  perform public.save_recipe(shared_recipe,'가족 레시피',create_new=>true,
    ingredients=>jsonb_build_array(jsonb_build_object('food_id',first_food,'name','쌀')),
    steps=>'[]', photo_id=>shared_photo);
  first_meal := (public.save_meal_for_child(first_id,date=>'2025-01-02',meal_type=>'breakfast',
    eaten=>true,foods=>jsonb_build_array(jsonb_build_object('food_id',first_food)))->>'id')::uuid;
  perform public.save_meal_for_child(second_id,date=>'2025-01-02',meal_type=>'breakfast',
    eaten=>true,foods=>jsonb_build_array(jsonb_build_object('food_id',second_food)));
  insert into public.sleep_logs(child_id,date,bed_time) values
    (first_id,'2025-01-01','2025-01-01 21:00'),(second_id,'2025-01-01','2025-01-01 21:00');
  insert into public.milestones(child_id,date,type,title) values(first_id,'2025-01-01','word','엄마');
  insert into public.body_measures(child_id,date,weight_kg) values(first_id,'2025-01-01',12);
  insert into public.preparation_tasks(name) values('가족 일정');
  insert into public.shopping_items(name) values('가족 준비물');

  begin
    perform public.delete_child_records(owner_b,foreign_child);
    raise exception 'mismatched owner accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.delete_child_records(owner_a,foreign_child);
  next_id := public.delete_child_records(owner_a,first_id);
  if next_id is distinct from second_id or public.delete_child_records(owner_a,first_id) is distinct from second_id then
    raise exception 'remaining child or retry result is wrong';
  end if;
  set constraints all immediate;
  if exists(select 1 from public.children where id=first_id)
    or exists(select 1 from public.food_status_history where food_id=first_food)
    or exists(select 1 from public.meal_entries where id=first_meal)
    or exists(select 1 from public.sleep_logs where child_id=first_id)
    or exists(select 1 from public.body_measures where child_id=first_id)
    or exists(select 1 from public.milestones where child_id=first_id)
    or not exists(select 1 from public.children where id=foreign_child)
    or not exists(select 1 from public.meal_entries where child_id=second_id)
    or not exists(select 1 from public.sleep_logs where child_id=second_id)
    or not exists(select 1 from public.recipe_ingredients where recipe_id=shared_recipe and food_id=second_food)
    or not exists(select 1 from public.recipes where id=shared_recipe and photo_id=shared_photo)
    or not exists(select 1 from public.preparation_tasks where owner_id=owner_a)
    or not exists(select 1 from public.shopping_items where owner_id=owner_a)
  then raise exception 'wrong delete scope'; end if;
  begin
    insert into public.body_measures(child_id,date,weight_kg) values(first_id,'2025-01-03',12);
    raise exception 'stale child write accepted';
  exception when foreign_key_violation then null;
  end;
  if public.delete_child_records(owner_a,second_id) is not null then
    raise exception 'last child must return setup';
  end if;
  shared_only := public.export_family_backup();
  perform public.import_backup(shared_only);
  if public.export_family_backup()->'data' <> shared_only->'data' then
    raise exception 'shared data could not be restored without a child';
  end if;
end;
$$;
rollback;
