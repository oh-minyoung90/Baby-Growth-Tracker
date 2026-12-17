-- Save the previous night's sleep and today's naps together. Each row keeps its calendar date.
create function public.save_home_sleep(p_child_id uuid, p_changes jsonb)
returns setof public.sleep_logs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  change record;
  saved public.sleep_logs;
begin
  if jsonb_array_length(p_changes) not between 1 and 2 then
    raise exception using errcode = '22023', message = 'expected one or two sleep changes';
  end if;

  for change in
    select *
    from jsonb_to_recordset(p_changes) as entry(
      id uuid, expected_version timestamptz, date date,
      bed_time timestamp, wake_time timestamp, naps jsonb, memo text
    )
    order by entry.date
  loop
    if change.id is null then
      insert into public.sleep_logs (child_id, date, bed_time, wake_time, naps, memo)
      values (p_child_id, change.date, change.bed_time, change.wake_time, change.naps, change.memo)
      on conflict (child_id, date) do nothing
      returning * into saved;
    elsif change.bed_time is null and change.wake_time is null
      and change.naps = '[]'::jsonb and change.memo is null then
      delete from public.sleep_logs as log
      where log.id = change.id and log.child_id = p_child_id and log.date = change.date
        and log.updated_at = change.expected_version;
      if not found then
        raise sqlstate 'PT409' using message = 'record_changed';
      end if;
      continue;
    else
      update public.sleep_logs as log
      set bed_time = change.bed_time, wake_time = change.wake_time, naps = change.naps, memo = change.memo
      where log.id = change.id and log.child_id = p_child_id and log.date = change.date
        and log.updated_at = change.expected_version
      returning * into saved;
    end if;

    if not found then
      raise sqlstate 'PT409' using message = 'record_changed';
    end if;
    return next saved;
  end loop;
end;
$$;

revoke all on function public.save_home_sleep(uuid, jsonb) from public, anon;
grant execute on function public.save_home_sleep(uuid, jsonb) to authenticated;
