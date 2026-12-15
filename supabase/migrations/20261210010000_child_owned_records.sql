-- T-56-3. children_owner_id_key stays in place until child-aware screens are ready.
-- The scalar subquery deliberately fails for ambiguous legacy writes.
create function public.single_child_id() returns uuid
language sql stable security invoker set search_path = '' as $$
  select (select c.id from public.children c where c.owner_id = auth.uid());
$$;
revoke all on function public.single_child_id() from public, anon;
grant execute on function public.single_child_id() to authenticated;

alter table public.children add constraint children_id_owner_key unique (id, owner_id);

-- These locks last until commit. Existing business triggers must not rewrite
-- timestamps or revalidate historical dates just because an ID is backfilled.
do $$
declare
  tbl text;
begin
  foreach tbl in array array['body_measures','milestones','sleep_logs','foods','meal_entries'] loop
    execute format('alter table public.%I add column child_id uuid', tbl);
    execute format('alter table public.%I disable trigger user', tbl);
    execute format('update public.%I r set child_id = c.id from public.children c where c.owner_id = r.owner_id', tbl);
    execute format('alter table public.%I enable trigger user', tbl);
    -- An orphan aborts the whole migration. The deferred FK also supports v1-v3
    -- imports that insert historical records before restoring their child's DOB.
    execute format('alter table public.%I alter column child_id set not null,
      alter column child_id set default public.single_child_id(),
      add foreign key (child_id, owner_id) references public.children(id, owner_id)
      deferrable initially deferred', tbl);
  end loop;
end;
$$;

alter table public.body_measures drop constraint body_measures_owner_date_key,
  add unique (child_id, date);
alter table public.sleep_logs drop constraint sleep_logs_owner_date_key,
  add unique (child_id, date);
alter table public.meal_entries drop constraint meal_entries_owner_date_meal_type_key,
  add unique (child_id, date, meal_type);
alter table public.foods drop constraint foods_owner_name_key_key,
  add unique (child_id, name_key);
create index milestones_child_type_title_idx on public.milestones(child_id, type, title_key);

-- Both ends already have owner FKs. Keep the child fixed for a record's lifetime.
create function public.keep_record_child() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode='23514', message='기록의 아이는 변경할 수 없습니다';
end;
$$;
do $$
declare tbl text;
begin
  foreach tbl in array array['body_measures','milestones','sleep_logs','foods','meal_entries'] loop
    execute format('create trigger keep_record_child before update of child_id on public.%I
      for each row when (old.child_id is distinct from new.child_id)
      execute function public.keep_record_child()', tbl);
  end loop;
end;
$$;

create function public.check_meal_food_child() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.foods f, public.meal_entries e
    where f.id=new.food_id and e.id=new.meal_entry_id
      and (f.child_id <> e.child_id or f.owner_id <> new.owner_id)) then
    raise exception using errcode='23503', message='같은 아이의 음식과 식단만 연결할 수 있습니다';
  end if;
  return new;
end;
$$;
create trigger meal_food_child before insert or update on public.meal_entry_foods
  for each row execute function public.check_meal_food_child();
create trigger history_meal_child before insert or update on public.food_status_history
  for each row execute function public.check_meal_food_child();

create or replace function public.reject_before_birth()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  column_name text := tg_argv[0];
  value date;
  birth date;
begin
  value := (to_jsonb(new) ->> column_name)::date;
  select c.birth_date into birth from public.children c where c.id = new.child_id and c.owner_id = new.owner_id;
  if value is not null and birth is not null and value < birth then
    raise exception using
      errcode = '22007',
      message = format('%s는 생년월일(%s)보다 이를 수 없습니다', column_name, birth);
  end if;
  return new;
end;
$$;

create or replace function public.reject_duplicate_milestone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 수정할 때 유형·내용을 바꾸지 않았으면 검사하지 않는다
  if tg_op = 'UPDATE' and old.type = new.type and old.title_key = new.title_key then
    return null;
  end if;
  if exists (
    select 1 from public.milestones
    where child_id = new.child_id
      and type = new.type
      and title_key = new.title_key
      and id <> new.id
  ) then
    raise exception using errcode = '23505', message = '같은 유형에 같은 내용이 이미 있습니다';
  end if;
  return null;
end;
$$;

create or replace function public.reject_duplicate_milestone_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from inserted_milestones n
    join public.milestones existing
      on existing.child_id = n.child_id and existing.type = n.type
      and existing.title_key = n.title_key and existing.id <> n.id
  ) then
    raise exception using errcode = '23505', message = '같은 유형에 같은 내용이 이미 있습니다';
  end if;
  return null;
end;
$$;

create or replace function public.seed_default_foods_for_child(p_child_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  added integer;
begin
  if not exists (select 1 from public.children where id = p_child_id and owner_id = uid) then
    raise exception using errcode = '42501', message = '로그인이 필요합니다';
  end if;

  insert into public.foods (owner_id, child_id, name, food_group, is_default)
  select uid, p_child_id, d.name, d.food_group, true
  from (
    values
      ('쌀', 'grain'), ('찹쌀', 'grain'), ('오트밀', 'grain'), ('보리', 'grain'),
      ('감자', 'grain'), ('고구마', 'grain'), ('밀가루', 'grain'),
      ('애호박', 'vegetable'), ('단호박', 'vegetable'), ('브로콜리', 'vegetable'),
      ('콜리플라워', 'vegetable'), ('당근', 'vegetable'), ('양배추', 'vegetable'),
      ('청경채', 'vegetable'), ('시금치', 'vegetable'), ('무', 'vegetable'),
      ('오이', 'vegetable'), ('양파', 'vegetable'), ('가지', 'vegetable'), ('버섯', 'vegetable'),
      ('사과', 'fruit'), ('배', 'fruit'), ('바나나', 'fruit'), ('아보카도', 'fruit'),
      ('블루베리', 'fruit'), ('딸기', 'fruit'), ('수박', 'fruit'), ('귤', 'fruit'),
      ('소고기', 'protein'), ('닭고기', 'protein'), ('돼지고기', 'protein'),
      ('흰살생선', 'protein'), ('연어', 'protein'), ('달걀노른자', 'protein'),
      ('달걀흰자', 'protein'),
      ('요거트', 'dairy'), ('치즈', 'dairy'), ('우유', 'dairy'),
      ('두부', 'etc'), ('김', 'etc'), ('참깨', 'etc'), ('땅콩', 'etc')
  ) as d (name, food_group)
  on conflict (child_id, name_key) do nothing;

  get diagnostics added = row_count;
  return added;
end;
$$;

revoke all on function public.seed_default_foods_for_child(uuid) from public, anon;
grant execute on function public.seed_default_foods_for_child(uuid) to authenticated;

create or replace function public.seed_default_foods() returns integer
language sql security invoker set search_path = '' as $$
  select * from public.seed_default_foods_for_child(public.single_child_id());
$$;

create or replace function public.food_meal_counts_for_child(p_child_id uuid)
returns table (food_id uuid, eaten_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select ef.food_id, count(*)
  from public.meal_entry_foods ef
  join public.meal_entries e on e.id = ef.meal_entry_id and e.owner_id = ef.owner_id
  where ef.owner_id = auth.uid() and e.child_id = p_child_id and e.eaten and ef.food_id is not null
  group by ef.food_id;
$$;

revoke all on function public.food_meal_counts_for_child(uuid) from public, anon;
grant execute on function public.food_meal_counts_for_child(uuid) to authenticated;

create or replace function public.food_meal_counts() returns table (food_id uuid, eaten_count bigint)
language sql stable security invoker set search_path = '' as $$
  select * from public.food_meal_counts_for_child(public.single_child_id());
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
    'body_measures', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'child_id' order by t.id), '[]'::jsonb) from public.body_measures t where t.owner_id = uid),
    'milestones', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'child_id' - 'title_key' order by t.id), '[]'::jsonb) from public.milestones t where t.owner_id = uid),
    'sleep_logs', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'child_id' order by t.id), '[]'::jsonb) from public.sleep_logs t where t.owner_id = uid),
    'foods', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' - 'child_id' - 'name_key' order by t.id), '[]'::jsonb) from public.foods t where t.owner_id = uid),
    'photos', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.photos t where t.owner_id = uid),
    'recipes', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.recipes t where t.owner_id = uid),
    'recipe_ingredients', (select coalesce(jsonb_agg(to_jsonb(t) - 'owner_id' order by t.id), '[]'::jsonb) from public.recipe_ingredients t where t.owner_id = uid),
    'meal_entries', (select coalesce(jsonb_agg(
      case when t.menu_name is null then to_jsonb(t) - 'owner_id' - 'child_id' - 'menu_name'
        else to_jsonb(t) - 'owner_id' - 'child_id' end order by t.id), '[]'::jsonb) from public.meal_entries t where t.owner_id = uid),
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
        and not a.attisdropped and a.attgenerated='' and a.attname not in ('owner_id','child_id');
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
        and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname not in ('owner_id','child_id');
      if table_name in ('foods','body_measures','sleep_logs','milestones','meal_entries') then
        execute format('insert into public.%I (%s, owner_id, child_id) select %s, $2, $3 from jsonb_populate_recordset(null::public.%I, $1)', table_name, columns_sql, columns_sql, table_name)
          using data_rows->table_name, uid, (data_rows->'children'->0->>'id')::uuid;
        continue;
      end if;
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
