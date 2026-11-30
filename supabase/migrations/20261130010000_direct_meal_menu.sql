-- 직접 입력 메뉴는 식단에만 저장하며 음식·레시피 카탈로그와 섭취 집계에 연결하지 않는다.
alter table public.meal_entries add column menu_name text
  constraint meal_entries_menu_name_length check (char_length(menu_name) <= 80 and btrim(menu_name) <> '');

create function public.save_meal_entry_with_menu(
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
  direct_menu text := nullif(btrim(save_meal_entry_with_menu.menu_name), '');
begin
  if uid is null then
    raise exception using errcode = '42501', message = '로그인이 필요합니다';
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
  if save_meal_entry_with_menu.id is not null then
    select e.id into entry_id from public.meal_entries e
    where e.id = save_meal_entry_with_menu.id and e.owner_id = uid for update;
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
      select 1 from public.foods f where f.id = (x ->> 'food_id')::uuid and f.owner_id = uid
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
    insert into public.meal_entries (owner_id, date, meal_type, eaten, intake, memo, menu_name)
    values (uid, save_meal_entry_with_menu.date, save_meal_entry_with_menu.meal_type, save_meal_entry_with_menu.eaten,
      save_meal_entry_with_menu.intake, save_meal_entry_with_menu.memo, direct_menu)
    returning meal_entries.id into entry_id;
  else
    -- 날짜·체크가 그대로면 날짜 검증 트리거를 다시 실행하지 않는다 (T-39).
    update public.meal_entries e set intake = save_meal_entry_with_menu.intake, memo = save_meal_entry_with_menu.memo,
      menu_name = direct_menu
    where e.id = entry_id and e.owner_id = uid;
    update public.meal_entries e set date = save_meal_entry_with_menu.date,
      meal_type = save_meal_entry_with_menu.meal_type, eaten = save_meal_entry_with_menu.eaten
    where e.id = entry_id and e.owner_id = uid
      and (e.date is distinct from save_meal_entry_with_menu.date
        or e.meal_type is distinct from save_meal_entry_with_menu.meal_type
        or e.eaten is distinct from save_meal_entry_with_menu.eaten);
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

revoke execute on function public.save_meal_entry_with_menu(uuid, date, text, boolean, jsonb, jsonb, text, text, text) from public, anon;
grant execute on function public.save_meal_entry_with_menu(uuid, date, text, boolean, jsonb, jsonb, text, text, text) to authenticated;

create or replace function public.save_meal_entry(
  id uuid default null,
  date date default null,
  meal_type text default null,
  eaten boolean default false,
  foods jsonb default '[]'::jsonb,
  recipes jsonb default '[]'::jsonb,
  intake text default null,
  memo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  direct_menu text;
begin
  -- 이전 화면에서 식단을 수정해도 직접 입력한 메뉴를 보존한다.
  if uid is not null and id is not null then
    perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
    select e.menu_name into direct_menu from public.meal_entries e
    where e.id = save_meal_entry.id and e.owner_id = uid;
  end if;
  return public.save_meal_entry_with_menu(id, date, meal_type, eaten, foods, recipes,
    intake, memo, direct_menu);
end;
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
  return public.save_meal_entry_with_menu(null, copy_meal_entry.date, copy_meal_entry.meal_type,
    false, foods, recipes, null, source.memo, source.menu_name);
end;
$$;

create or replace function public.export_backup()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null then raise exception using errcode='42501', message='로그인이 필요합니다'; end if;
  -- 하나의 SELECT에서 모든 테이블을 읽어 연결 관계가 일관된 스냅샷을 만든다.
  select jsonb_build_object('schema_version', 3, 'exported_at', now(), 'source_owner_id', uid,
    'data', jsonb_build_object(
    'preparation_tasks', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.preparation_tasks t where t.owner_id = uid),
    'shopping_items', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.shopping_items t where t.owner_id = uid),
    'children', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.children t where t.owner_id = uid),
    'body_measures', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.body_measures t where t.owner_id = uid),
    'milestones', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'title_key' order by t.id), '[]'::jsonb) from public.milestones t where t.owner_id = uid),
    'sleep_logs', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.sleep_logs t where t.owner_id = uid),
    'foods', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'name_key' order by t.id), '[]'::jsonb) from public.foods t where t.owner_id = uid),
    'photos', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.photos t where t.owner_id = uid),
    'recipes', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.recipes t where t.owner_id = uid),
    'recipe_ingredients', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.recipe_ingredients t where t.owner_id = uid),
    'meal_entries', (select coalesce(jsonb_agg(
      case when t.menu_name is null then to_jsonb(t) - 'owner_id' - 'menu_name'
        else to_jsonb(t) - 'owner_id' end order by t.id), '[]'::jsonb) from public.meal_entries t where t.owner_id = uid),
    'meal_entry_foods', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.meal_entry_foods t where t.owner_id = uid),
    'meal_entry_recipes', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.meal_entry_recipes t where t.owner_id = uid),
    'food_status_history', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.food_status_history t where t.owner_id = uid)
  )) into result;
  return result;
end;
$$;

create or replace function public.import_backup(payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); source_uid uuid;
  table_names text[] := ARRAY['children', 'body_measures', 'milestones', 'sleep_logs', 'foods', 'photos', 'recipes', 'recipe_ingredients', 'meal_entries', 'meal_entry_foods', 'meal_entry_recipes', 'food_status_history', 'shopping_items', 'preparation_tasks'];
  table_name text; field_schema jsonb; fk_targets jsonb;
  columns_sql text; allowed text[]; rows jsonb; data_rows jsonb;
  id_maps jsonb := '{}'::jsonb; map_values jsonb; current_ids jsonb;
  result_rows jsonb; total_rows integer := 0;
begin
  if uid is null then raise exception using errcode='42501', message='로그인이 필요합니다'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or (payload->'schema_version' is null or payload->'schema_version' not in ('1'::jsonb,'2'::jsonb,'3'::jsonb)) then
    if jsonb_typeof(payload->'schema_version') = 'number' and (payload->>'schema_version')::numeric > 3 then
      raise exception using errcode='22023', message='backup_newer_version';
    end if;
    raise exception using errcode='22023', message='backup_invalid';
  end if;
  -- v1 파일은 쇼핑 항목이 없는 형식이다. 전체 교체 의미를 유지하며 빈 쇼핑 목록으로 복원한다.
  if payload->'schema_version' = '1'::jsonb then
    if (payload->'data') ? 'shopping_items' then raise exception using errcode='22023', message='backup_invalid'; end if;
    payload := jsonb_set(jsonb_set(payload, '{schema_version}', '2'::jsonb), '{data,shopping_items}', '[]'::jsonb);
  end if;
  -- v2에는 할 일이 없었다. 과거 백업의 전체 교체는 빈 할 일 목록을 뜻한다.
  if payload->'schema_version' = '2'::jsonb then
    if (payload->'data') ? 'preparation_tasks' then raise exception using errcode='22023', message='backup_invalid'; end if;
    payload := jsonb_set(jsonb_set(payload, '{schema_version}', '3'::jsonb), '{data,preparation_tasks}', '[]'::jsonb);
  end if;
  if pg_column_size(payload) > 10485760 then raise exception using errcode='22023', message='backup_size'; end if;
  begin
    if (select count(*) from jsonb_object_keys(payload)) <> 4
      or not (payload ?& ARRAY['schema_version','exported_at','source_owner_id','data'])
      or jsonb_typeof(payload->'data') <> 'object'
      or (select count(*) from jsonb_object_keys(payload->'data')) <> cardinality(table_names)
      or not ((payload->'data') ?& table_names)
      or jsonb_typeof(payload->'exported_at') <> 'string'
      or (payload->>'exported_at')::timestamptz is null then
      raise exception 'invalid';
    end if;
    source_uid := (payload->>'source_owner_id')::uuid;
    if source_uid is null then raise exception 'invalid'; end if;
    data_rows := payload->'data';
    -- 프로필 사진이 없는 기존 백업도 전체 교체로 가져온다.
    if jsonb_typeof(data_rows->'children') = 'array' and jsonb_array_length(data_rows->'children') = 1
       and jsonb_typeof(data_rows->'children'->0) = 'object'
       and not ((data_rows->'children'->0) ? 'profile_photo') then
      data_rows := jsonb_set(data_rows, '{children,0,profile_photo}', 'null'::jsonb);
    end if;
    -- 직접 입력 메뉴가 없는 이전 백업에서도 기존 식단을 복원한다.
    if jsonb_typeof(data_rows->'meal_entries') = 'array' then
      select coalesce(jsonb_agg(case
        when jsonb_typeof(r.value) = 'object' and not (r.value ? 'menu_name')
          then r.value || jsonb_build_object('menu_name', null::text)
        else r.value end order by r.ordinality), '[]'::jsonb)
      into result_rows from jsonb_array_elements(data_rows->'meal_entries') with ordinality r(value, ordinality);
      data_rows := jsonb_set(data_rows, '{meal_entries}', result_rows);
    end if;
    -- 복원 중 다른 쓰기가 끼어들지 않게 한다. 행 단위 RLS 우회는 본인 owner_id로만 한정한다.
    perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
    lock table public.children, public.body_measures, public.milestones, public.sleep_logs,
      public.foods, public.photos, public.recipes, public.recipe_ingredients, public.meal_entries,
      public.meal_entry_foods, public.meal_entry_recipes, public.food_status_history, public.shopping_items, public.preparation_tasks in exclusive mode;
    foreach table_name in array table_names loop
      rows := data_rows->table_name;
      if jsonb_typeof(rows) <> 'array' then raise exception 'invalid'; end if;
      total_rows := total_rows + jsonb_array_length(rows);
      if total_rows > 20000 then raise exception 'size'; end if;
      select array_agg(a.attname::text order by a.attnum),
        jsonb_object_agg(a.attname, jsonb_build_object('required', a.attnotnull, 'type',
          case when t.typname='bool' then 'boolean' when t.typcategory='N' then 'number'
            when t.typname='jsonb' then 'array' else 'string' end))
        into allowed, field_schema
      from pg_catalog.pg_attribute a join pg_catalog.pg_type t on t.oid=a.atttypid
      where a.attrelid=('public.' || table_name)::regclass and a.attnum>0
        and not a.attisdropped and a.attgenerated='' and a.attname<>'owner_id';
      if exists (select 1 from jsonb_array_elements(rows) r where case
        when jsonb_typeof(r)<>'object' then true else not (r ?& allowed)
          or (select count(*) from jsonb_object_keys(r)) <> cardinality(allowed) end) then raise exception 'invalid'; end if;
      if exists (select 1 from jsonb_array_elements(rows) r cross join jsonb_each(field_schema) f
        where case when r->f.key='null'::jsonb then (f.value->>'required')::boolean
          else jsonb_typeof(r->f.key) <> f.value->>'type' end) then raise exception 'invalid'; end if;
      if (select count(distinct (r->>'id')::uuid) from jsonb_array_elements(rows) r) <> jsonb_array_length(rows) then raise exception 'invalid'; end if;
      if table_name='photos' and exists (select 1 from jsonb_array_elements(rows) r
        where r->>'storage_path' <> source_uid::text || '/' || ((r->>'id')::uuid)::text || '.jpg') then raise exception 'invalid'; end if;
      -- 행마다 SQL·JSON 누적 복사를 반복하지 않고 ID 충돌을 한 번의 집계로 처리한다.
      execute format('select coalesce(jsonb_object_agg(((r->>''id'')::uuid)::text,
        case when existing.id is null then (r->>''id'')::uuid else gen_random_uuid() end), ''{}''::jsonb)
        from jsonb_array_elements($1) r left join public.%I existing
          on existing.id=(r->>''id'')::uuid and existing.owner_id<>$2', table_name)
        into map_values using rows, uid;
      id_maps := id_maps || jsonb_build_object(table_name, map_values);
    end loop;
    if exists (select 1 from jsonb_array_elements(data_rows->'sleep_logs') r
      cross join lateral jsonb_array_elements(r->'naps') nap where case when jsonb_typeof(nap)<>'object' then true else
        not (nap ?& ARRAY['start','end']) or (select count(*) from jsonb_object_keys(nap))<>2
        or jsonb_typeof(nap->'start')<>'string' or jsonb_typeof(nap->'end')<>'string' end) then raise exception 'invalid'; end if;
    if jsonb_array_length(data_rows->'children') > 1 or
      (jsonb_array_length(data_rows->'children') = 0 and total_rows > 0) then raise exception 'invalid'; end if;
    -- 참조는 같은 파일 안으로만 제한한다. 타인 ID와 충돌할 때만 재발급하고 연결도 함께 바꾼다.
    foreach table_name in array table_names loop
      select coalesce(jsonb_object_agg(source_column,target_table),'{}'::jsonb) into fk_targets from (values
          ('recipes','photo_id','photos'),
          ('recipe_ingredients','recipe_id','recipes'),
          ('recipe_ingredients','food_id','foods'),
          ('meal_entry_foods','meal_entry_id','meal_entries'),
          ('meal_entry_foods','food_id','foods'),
          ('meal_entry_recipes','meal_entry_id','meal_entries'),
          ('meal_entry_recipes','recipe_id','recipes'),
          ('food_status_history','food_id','foods'),
          ('food_status_history','meal_entry_id','meal_entries')
      ) x(source_table, source_column, target_table) where source_table=table_name;
      if exists (select 1 from jsonb_array_elements(data_rows->table_name) r
        cross join jsonb_each_text(fk_targets) fk where r->>fk.key is not null
          and not ((id_maps->fk.value) ? (((r->>fk.key)::uuid)::text))) then raise exception 'invalid'; end if;
      -- 행마다 전체 ID 맵에서 큰 중첩 객체를 다시 추출하지 않는다.
      current_ids := id_maps->table_name;
      select coalesce(jsonb_agg(r.value || jsonb_build_object('id',mapped.value)
        || coalesce((select jsonb_object_agg(fk.key,case when r.value->>fk.key is null then 'null'::jsonb
          else id_maps->fk.value->(((r.value->>fk.key)::uuid)::text) end) from jsonb_each_text(fk_targets) fk),'{}'::jsonb)
        || case when table_name='photos' then jsonb_build_object('storage_path',uid::text || '/' ||
          mapped.value || '.jpg') else '{}'::jsonb end
        order by r.ordinality),'[]'::jsonb) into result_rows
      from jsonb_array_elements(data_rows->table_name) with ordinality r(value,ordinality)
      left join jsonb_each_text(current_ids) mapped on mapped.key=((r.value->>'id')::uuid)::text;
      data_rows := jsonb_set(data_rows, ARRAY[table_name], result_rows);
    end loop;
    -- 자식→부모 순으로 본인 데이터만 지운다. Storage 실제 파일은 유지한다.
    foreach table_name in array ARRAY['preparation_tasks','shopping_items','food_status_history','meal_entry_foods','meal_entry_recipes','meal_entries','recipe_ingredients','recipes','photos','foods','sleep_logs','milestones','body_measures','children'] loop
      execute format('delete from public.%I where owner_id=$1', table_name) using uid;
    end loop;
    -- 아이 정보 수정 뒤에도 남아 있는 생년월일 이전 기록을 보존한다.
    -- 아이 정보는 마지막에 원래 값으로 넣고 검증·RLS·타임스탬프 트리거는 비활성화하지 않는다.
    foreach table_name in array ARRAY['preparation_tasks','shopping_items','body_measures','milestones','sleep_logs','foods','photos','recipes','recipe_ingredients','meal_entries','meal_entry_foods','meal_entry_recipes','food_status_history','children'] loop
      select string_agg(format('%I', a.attname), ', ' order by a.attnum) into columns_sql
      from pg_catalog.pg_attribute a where a.attrelid = ('public.' || table_name)::regclass
        and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname <> 'owner_id';
      execute format('insert into public.%I (%s, owner_id) select %s, $2 from jsonb_populate_recordset(null::public.%I, $1)', table_name, columns_sql, columns_sql, table_name)
        using data_rows->table_name, uid;
    end loop;
  exception when others then
    -- 예외 블록 전체가 롤백된다. 레코드 값이 포함된 DB 상세 오류는 노출하지 않는다.
    if sqlerrm='size' then raise exception using errcode='22023', message='backup_size'; end if;
    raise exception using errcode='22023', message='backup_invalid';
  end;
end;
$$;
