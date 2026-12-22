-- SEC-01/02: catalog checks complement actual API requests. No user data changes.
begin;
do $$
declare
  protected_tables text[] := array[
    'children','body_measures','milestones','sleep_logs','foods','photos','recipes',
    'recipe_ingredients','meal_entries','meal_entry_foods','meal_entry_recipes',
    'food_status_history','shopping_items','preparation_tasks'
  ];
  table_name text;
  function_name text;
  procedure_oid regprocedure;
begin
  foreach table_name in array protected_tables loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=table_name and c.relrowsecurity
    ) then raise exception 'RLS missing: %', table_name; end if;
    if not exists (
      select 1 from pg_policies p where p.schemaname='public' and p.tablename=table_name
        and p.cmd in ('SELECT','ALL') and 'authenticated'=any(p.roles)
    ) then raise exception 'authenticated read policy missing: %', table_name; end if;
  end loop;

  -- New app tables must not bypass the 14-table RLS boundary.
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity) then
    raise exception 'public table without RLS';
  end if;

  -- SECURITY DEFINER functions that can read/write protected rows must not be anonymous RPCs.
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE')) then
    raise exception 'anonymous SECURITY DEFINER access';
  end if;
  foreach function_name in array array[
    'public.import_backup_rows(jsonb)', 'public.require_meal_version(uuid,uuid,timestamptz)',
    'public.recalc_food(uuid,uuid)', 'public.recalc_meal_foods(uuid[],uuid)'
  ] loop
    procedure_oid := to_regprocedure(function_name);
    if procedure_oid is null or has_function_privilege('authenticated',procedure_oid,'EXECUTE')
      or has_function_privilege('anon',procedure_oid,'EXECUTE') then
      raise exception 'internal RPC exposed: %', function_name;
    end if;
  end loop;
  foreach table_name in array array['meal_entries','meal_entry_foods','meal_entry_recipes','food_status_history'] loop
    if has_table_privilege('authenticated','public.'||table_name,'INSERT,UPDATE,DELETE')
      or has_any_column_privilege('authenticated','public.'||table_name,'INSERT,UPDATE') then
      raise exception 'protected direct write exposed: %', table_name;
    end if;
  end loop;
  if not exists (select 1 from storage.buckets where id='recipe-photos' and not public) then
    raise exception 'recipe photo bucket is public or missing';
  end if;
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then
    raise exception 'storage object RLS missing';
  end if;
end;
$$;
rollback;
