-- T-57. Preserve child relationships in v4 and keep v1-v3 clients compatible.
create function public.export_family_backup()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null then raise exception using errcode='42501', message='로그인이 필요합니다'; end if;
  -- 하나의 SELECT에서 모든 테이블을 읽어 연결 관계가 일관된 스냅샷을 만든다.
  select jsonb_build_object('schema_version', 4, 'exported_at', now(), 'source_owner_id', uid,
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

revoke all on function public.export_family_backup() from public, anon;
grant execute on function public.export_family_backup() to authenticated;

create or replace function public.export_backup()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb := public.export_family_backup();
  table_name text;
  legacy_rows jsonb;
begin
  if jsonb_array_length(payload->'data'->'children') > 1 then
    raise exception using errcode='22023', message='backup_multiple_children';
  end if;
  foreach table_name in array array['body_measures','milestones','sleep_logs','foods','meal_entries'] loop
    select coalesce(jsonb_agg(r.value - 'child_id' order by r.ordinality), '[]'::jsonb)
      into legacy_rows
    from jsonb_array_elements(payload->'data'->table_name) with ordinality r(value, ordinality);
    payload := jsonb_set(payload, array['data',table_name], legacy_rows);
  end loop;
  return jsonb_set(payload, '{schema_version}', '3'::jsonb);
end;
$$;

alter function public.import_single_child_backup(jsonb) rename to import_backup_rows;

create or replace function public.import_backup_rows(payload jsonb)
returns void language plpgsql security definer set search_path = '' set jit = off as $$
declare
  uid uuid := auth.uid(); source_uid uuid;
  family_format boolean := coalesce(payload->'schema_version' = '4'::jsonb, false);
  child_tables text[] := ARRAY['body_measures','milestones','sleep_logs','foods','meal_entries'];
  table_names text[] := ARRAY['children', 'body_measures', 'milestones', 'sleep_logs', 'foods', 'photos', 'recipes', 'recipe_ingredients', 'meal_entries', 'meal_entry_foods', 'meal_entry_recipes', 'food_status_history', 'shopping_items', 'preparation_tasks'];
  table_name text; field_schema jsonb; fk_targets jsonb;
  columns_sql text; allowed text[]; rows jsonb; data_rows jsonb;
  id_maps jsonb := '{}'::jsonb; map_values jsonb; current_ids jsonb;
  result_rows jsonb; total_rows integer := 0;
begin
  if uid is null then raise exception using errcode='42501', message='로그인이 필요합니다'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or (payload->'schema_version' is null or payload->'schema_version' not in ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb)) then
    if jsonb_typeof(payload->'schema_version') = 'number' and (payload->>'schema_version')::numeric > 4 then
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
    -- 기존 파일에는 프로필 사진이 없을 수 있다.
    if jsonb_typeof(data_rows->'children') = 'array' then
      select coalesce(jsonb_agg(case
        when jsonb_typeof(r.value) = 'object' and not (r.value ? 'profile_photo')
          then r.value || jsonb_build_object('profile_photo', null::text)
        else r.value end order by r.ordinality), '[]'::jsonb)
      into result_rows from jsonb_array_elements(data_rows->'children') with ordinality r(value, ordinality);
      data_rows := jsonb_set(data_rows, '{children}', result_rows);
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
        and not a.attisdropped and a.attgenerated='' and a.attname <> 'owner_id' and (family_format or a.attname <> 'child_id');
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
    if (not family_format and jsonb_array_length(data_rows->'children') > 1) or
      (jsonb_array_length(data_rows->'children') = 0 and total_rows > 0) then raise exception 'invalid'; end if;
    -- 참조는 같은 파일 안으로만 제한한다. 타인 ID와 충돌할 때만 재발급하고 연결도 함께 바꾼다.
    foreach table_name in array table_names loop
      select coalesce(jsonb_object_agg(source_column,target_table),'{}'::jsonb) into fk_targets from (values
          ('body_measures','child_id','children'),
          ('milestones','child_id','children'),
          ('sleep_logs','child_id','children'),
          ('foods','child_id','children'),
          ('meal_entries','child_id','children'),
          ('recipes','photo_id','photos'),
          ('recipe_ingredients','recipe_id','recipes'),
          ('recipe_ingredients','food_id','foods'),
          ('meal_entry_foods','meal_entry_id','meal_entries'),
          ('meal_entry_foods','food_id','foods'),
          ('meal_entry_recipes','meal_entry_id','meal_entries'),
          ('meal_entry_recipes','recipe_id','recipes'),
          ('food_status_history','food_id','foods'),
          ('food_status_history','meal_entry_id','meal_entries')
      ) x(source_table, source_column, target_table) where source_table=table_name and (family_format or source_column <> 'child_id');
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
        and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname <> 'owner_id' and (family_format or a.attname <> 'child_id');
      if not family_format and table_name = any(child_tables) then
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

create or replace function public.import_backup(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception using errcode='42501', message='로그인이 필요합니다'; end if;
  -- Keep family creation, meal edits and restore in the same lock order.
  perform pg_advisory_xact_lock(hashtextextended('family:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
  lock table public.children in share row exclusive mode;
  if payload->'schema_version' in ('1'::jsonb,'2'::jsonb,'3'::jsonb)
    and (select count(*) from public.children where owner_id=uid) > 1 then
    raise exception using errcode='22023', message='backup_multiple_children';
  end if;
  perform public.import_backup_rows(payload);
end;
$$;
