-- Existing timestamps serve as edit versions. They must advance even within a transaction.
create function public.advance_record_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['meal_entries', 'sleep_logs', 'body_measures', 'milestones'] loop
    execute format('drop trigger %I on public.%I', table_name || '_set_updated_at', table_name);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.advance_record_version()',
      table_name || '_set_updated_at', table_name
    );
  end loop;
end;
$$;

-- Reuse the existing meal transaction lock and keep the row locked through the write.
-- Old clients keep their existing RPC signatures during the deployment window.
create function public.require_meal_version(
  p_child_id uuid, p_id uuid, p_expected_updated_at timestamptz
) returns void language plpgsql set search_path = '' as $$
declare
  found_version timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('meal:' || auth.uid()::text, 0));
  select e.updated_at into found_version
  from public.meal_entries e
  where e.id = p_id and e.owner_id = auth.uid() and e.child_id = p_child_id
  for update;
  if not found or p_expected_updated_at is distinct from found_version then
    raise sqlstate 'PT409' using message = 'record_changed';
  end if;
end;
$$;
revoke all on function public.require_meal_version(uuid, uuid, timestamptz) from public, anon, authenticated;

create function public.save_meal_for_child_versioned(
  p_child_id uuid, id uuid, p_expected_updated_at timestamptz, date date, meal_type text, eaten boolean, foods jsonb, recipes jsonb, intake text default null, memo text default null, menu_name text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_meal_version(p_child_id, id, p_expected_updated_at);
  return public.save_meal_for_child(p_child_id, id, date, meal_type, eaten, foods, recipes, intake, memo, menu_name);
end;
$$;
revoke all on function public.save_meal_for_child_versioned(uuid, uuid, timestamptz, date, text, boolean, jsonb, jsonb, text, text, text) from public, anon;
grant execute on function public.save_meal_for_child_versioned(uuid, uuid, timestamptz, date, text, boolean, jsonb, jsonb, text, text, text) to authenticated;

create function public.set_meal_status_versioned(
  p_child_id uuid, id uuid, p_expected_updated_at timestamptz, status text
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_meal_version(p_child_id, id, p_expected_updated_at);
  return public.set_meal_status(id, status);
end;
$$;
revoke all on function public.set_meal_status_versioned(uuid, uuid, timestamptz, text) from public, anon;
grant execute on function public.set_meal_status_versioned(uuid, uuid, timestamptz, text) to authenticated;

create function public.move_meal_entry_versioned(
  p_child_id uuid, id uuid, p_expected_updated_at timestamptz, date date, meal_type text, uncheck boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_meal_version(p_child_id, id, p_expected_updated_at);
  return public.move_meal_entry(id, date, meal_type, uncheck);
end;
$$;
revoke all on function public.move_meal_entry_versioned(uuid, uuid, timestamptz, date, text, boolean) from public, anon;
grant execute on function public.move_meal_entry_versioned(uuid, uuid, timestamptz, date, text, boolean) to authenticated;

create function public.copy_meal_entry_versioned(
  p_child_id uuid, id uuid, p_expected_updated_at timestamptz, date date, meal_type text
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_meal_version(p_child_id, id, p_expected_updated_at);
  return public.copy_meal_entry(id, date, meal_type);
end;
$$;
revoke all on function public.copy_meal_entry_versioned(uuid, uuid, timestamptz, date, text) from public, anon;
grant execute on function public.copy_meal_entry_versioned(uuid, uuid, timestamptz, date, text) to authenticated;

create function public.delete_meal_entry_versioned(
  p_child_id uuid, id uuid, p_expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_meal_version(p_child_id, id, p_expected_updated_at);
  perform public.delete_meal_entry(id);
end;
$$;
revoke all on function public.delete_meal_entry_versioned(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.delete_meal_entry_versioned(uuid, uuid, timestamptz) to authenticated;
