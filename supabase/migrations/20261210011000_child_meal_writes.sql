-- Child-aware RPCs for the upcoming selection UI. Legacy signatures keep the single-child default.

create or replace function public.add_food_for_child(
  p_child_id uuid,
  name text,
  food_group text,
  memo text default null,
  already_tried boolean default false,
  first_tried_date date default null,
  preference text default null
)
returns public.foods
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tried boolean := coalesce(add_food_for_child.already_tried, false);
  added public.foods;
begin
  if uid is null then
    raise exception using errcode = '42501', message = '로그인이 필요합니다';
  end if;
  if not exists (select 1 from public.children c where c.id=p_child_id and c.owner_id=uid) then
    raise exception using errcode='23503', message='아이 정보를 확인해 주세요';
  end if;
  if add_food_for_child.first_tried_date is not null and not tried then
    raise exception using
      errcode = '22023',
      message = '처음 먹은 날은 이미 먹어 본 음식에만 입력할 수 있습니다';
  end if;

  insert into public.foods (
    owner_id, child_id, name, food_group, memo, preference,
    status, manual_tried, manual_first_tried_date, first_tried_date
  )
  values (
    uid, p_child_id, add_food_for_child.name, add_food_for_child.food_group, add_food_for_child.memo, add_food_for_child.preference,
    case when tried then 'tried' else 'not_tried' end,
    tried, add_food_for_child.first_tried_date, add_food_for_child.first_tried_date
  )
  returning * into added;

  return added;
end;
$$;

revoke all on function public.add_food_for_child(uuid,text,text,text,boolean,date,text) from public, anon;
grant execute on function public.add_food_for_child(uuid,text,text,text,boolean,date,text) to authenticated;

create or replace function public.add_food(
  name text,
  food_group text,
  memo text default null,
  already_tried boolean default false,
  first_tried_date date default null,
  preference text default null
)
returns public.foods
language sql security invoker set search_path = '' as $$
  select * from public.add_food_for_child(public.single_child_id(), name, food_group, memo, already_tried, first_tried_date, preference);
$$;

create or replace function public.save_meal_for_child(
  p_child_id uuid,
  id uuid default null,
  date date default null,
  meal_type text default null,
  eaten boolean default false,
  foods jsonb default '[]'::jsonb,
  recipes jsonb default '[]'::jsonb,
  intake text default null,
  memo text default null,
  menu_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  entry_id uuid;
  affected uuid[];
  first_tried jsonb;
  direct_menu text := nullif(btrim(save_meal_for_child.menu_name), '');
begin
  if uid is null then
    raise exception using errcode = '42501', message = '로그인이 필요합니다';
  end if;
  if not exists (select 1 from public.children c where c.id=p_child_id and c.owner_id=uid) then
    raise exception using errcode='23503', message='아이 정보를 확인해 주세요';
  end if;
  if foods is null or recipes is null
    or jsonb_typeof(foods) <> 'array' or jsonb_typeof(recipes) <> 'array' then
    raise exception using errcode = '22023', message = '음식과 레시피는 배열이어야 합니다';
  end if;
  if jsonb_array_length(foods) + jsonb_array_length(recipes) = 0 and direct_menu is null then
    raise exception using errcode = '22023', message = '음식·레시피를 선택하거나 메뉴를 입력해 주세요';
  end if;
  if exists (select 1 from jsonb_array_elements(foods) x where jsonb_typeof(x) <> 'object')
    or exists (select 1 from jsonb_array_elements(recipes) x where jsonb_typeof(x) <> 'object') then
    raise exception using errcode = '22023', message = '음식과 레시피 항목의 형식이 올바르지 않습니다';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
  if save_meal_for_child.id is not null then
    select e.id into entry_id from public.meal_entries e
    where e.id = save_meal_for_child.id and e.owner_id = uid and e.child_id = p_child_id for update;
    if not found then
      raise exception using errcode = 'P0002', message = '식단을 찾을 수 없습니다';
    end if;
  end if;

  select coalesce(array_agg(distinct food_id), '{}'::uuid[]) into affected from (
    select ef.food_id from public.meal_entry_foods ef
    where ef.meal_entry_id = entry_id and ef.owner_id = uid
    union
    select (x ->> 'food_id')::uuid from jsonb_array_elements(foods) x
  ) related where food_id is not null;
  perform f.id from public.foods f
  where f.id = any(affected) and f.owner_id = uid order by f.id for update;
  if exists (
    select 1 from jsonb_array_elements(foods) x
    where (x ->> 'food_id') is not null and not exists (
      select 1 from public.foods f where f.id = (x ->> 'food_id')::uuid and f.owner_id = uid and f.child_id = p_child_id
    )
  ) then
    raise exception using errcode = '23503', message = '본인의 음식만 선택할 수 있습니다';
  end if;

  -- 이름과 소유권을 확인한 레시피만 연결한다. 삭제와 경합하지 않게 키를 잠근다.
  perform r.id from public.recipes r
  where r.owner_id = uid and r.id in (
    select (x ->> 'recipe_id')::uuid from jsonb_array_elements(recipes) x
  ) order by r.id for key share;
  if exists (
    select 1 from jsonb_array_elements(recipes) x
    where (x ->> 'recipe_id') is not null and not exists (
      select 1 from public.recipes r where r.id = (x ->> 'recipe_id')::uuid and r.owner_id = uid
    )
  ) then
    raise exception using errcode = '23503', message = '본인의 레시피만 선택할 수 있습니다';
  end if;

  if entry_id is null then
    insert into public.meal_entries (owner_id, child_id, date, meal_type, eaten, intake, memo, menu_name)
    values (uid, p_child_id, save_meal_for_child.date, save_meal_for_child.meal_type, save_meal_for_child.eaten,
      save_meal_for_child.intake, save_meal_for_child.memo, direct_menu)
    returning meal_entries.id into entry_id;
  else
    -- 날짜·체크가 그대로면 날짜 검증 트리거를 다시 실행하지 않는다 (T-39).
    update public.meal_entries e set intake = save_meal_for_child.intake, memo = save_meal_for_child.memo,
      menu_name = direct_menu
    where e.id = entry_id and e.owner_id = uid;
    update public.meal_entries e set date = save_meal_for_child.date,
      meal_type = save_meal_for_child.meal_type, eaten = save_meal_for_child.eaten
    where e.id = entry_id and e.owner_id = uid
      and (e.date is distinct from save_meal_for_child.date
        or e.meal_type is distinct from save_meal_for_child.meal_type
        or e.eaten is distinct from save_meal_for_child.eaten);
    delete from public.meal_entry_foods ef where ef.meal_entry_id = entry_id and ef.owner_id = uid;
    delete from public.meal_entry_recipes er where er.meal_entry_id = entry_id and er.owner_id = uid;
  end if;

  insert into public.meal_entry_foods (owner_id, meal_entry_id, food_id, food_name, position)
  select uid, entry_id, (x.value ->> 'food_id')::uuid,
    coalesce(f.name, x.value ->> 'food_name'), x.ordinality::integer - 1
  from jsonb_array_elements(foods) with ordinality x(value, ordinality)
  left join public.foods f on f.id = (x.value ->> 'food_id')::uuid and f.owner_id = uid;
  insert into public.meal_entry_recipes (owner_id, meal_entry_id, recipe_id, recipe_name, position)
  select uid, entry_id, (x.value ->> 'recipe_id')::uuid,
    coalesce(r.name, x.value ->> 'recipe_name'), x.ordinality::integer - 1
  from jsonb_array_elements(recipes) with ordinality x(value, ordinality)
  left join public.recipes r on r.id = (x.value ->> 'recipe_id')::uuid and r.owner_id = uid;

  first_tried := public.recalc_meal_foods(affected, entry_id);
  return jsonb_build_object('id', entry_id, 'first_tried_foods', first_tried);
end;
$$;

revoke all on function public.save_meal_for_child(uuid,uuid,date,text,boolean,jsonb,jsonb,text,text,text) from public, anon;
grant execute on function public.save_meal_for_child(uuid,uuid,date,text,boolean,jsonb,jsonb,text,text,text) to authenticated;

create or replace function public.save_meal_entry_with_menu(
  id uuid default null,
  date date default null,
  meal_type text default null,
  eaten boolean default false,
  foods jsonb default '[]'::jsonb,
  recipes jsonb default '[]'::jsonb,
  intake text default null,
  memo text default null,
  menu_name text default null
)
returns jsonb
language sql security invoker set search_path = '' as $$
  select public.save_meal_for_child(public.single_child_id(), id, date, meal_type, eaten, foods, recipes, intake, memo, menu_name);
$$;

create or replace function public.copy_meal_entry(id uuid, date date, meal_type text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  source public.meal_entries;
  foods jsonb;
  recipes jsonb;
begin
  if uid is null then
    raise exception using errcode = '42501', message = '로그인이 필요합니다';
  end if;
  if id is null or date is null or meal_type is null then
    raise exception using errcode = '22023', message = '원본 식단과 복사할 날짜·끼니가 필요합니다';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
  select * into source from public.meal_entries e
  where e.id = copy_meal_entry.id and e.owner_id = uid for share;
  if not found then
    raise exception using errcode = 'P0002', message = '식단을 찾을 수 없습니다';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('food_id', ef.food_id, 'food_name', ef.food_name) order by ef.position), '[]'::jsonb)
  into foods from public.meal_entry_foods ef where ef.meal_entry_id = source.id and ef.owner_id = uid;
  select coalesce(jsonb_agg(jsonb_build_object('recipe_id', er.recipe_id, 'recipe_name', er.recipe_name) order by er.position), '[]'::jsonb)
  into recipes from public.meal_entry_recipes er where er.meal_entry_id = source.id and er.owner_id = uid;
  -- 저장 함수가 대상 충돌·소유권·현재 이름·이름 보존을 같은 트랜잭션에서 검증한다.
  -- 먹음·섭취량은 복사하지 않으므로 음식 상태·횟수·첫 시도 알림도 새로 생기지 않는다.
  return public.save_meal_for_child(source.child_id, null, copy_meal_entry.date, copy_meal_entry.meal_type,
    false, foods, recipes, null, source.memo, source.menu_name);
end;
$$;
