-- SLEEP-07, SEC-01. Dev rollback regression for the combined home sleep write.
begin;
do $$
declare
  owner uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  child uuid;
begin
  insert into auth.users(id) values (owner), (other_owner);
  perform set_config('request.jwt.claim.sub', owner::text, true);
  child := (public.register_first_child('수면검증', '2020-01-01')).id;
  perform set_config('qa.home_sleep_child', child::text, true);
  perform set_config('qa.home_sleep_other_owner', other_owner::text, true);
end;
$$;

set local role authenticated;
do $$
declare
  child uuid := current_setting('qa.home_sleep_child')::uuid;
  last_night public.sleep_logs;
  today_log public.sleep_logs;
  changes jsonb;
  valid_changes jsonb;
  saved_count int;
begin
  insert into public.sleep_logs(child_id, date, bed_time, wake_time, naps)
  values (child, '2025-01-01', '2025-01-01 21:00', '2025-01-02 06:00',
    '[{"start":"2025-01-01T13:00","end":"2025-01-01T14:00"}]')
  returning * into last_night;
  insert into public.sleep_logs(child_id, date, bed_time, naps, memo)
  values (child, '2025-01-02', '2025-01-02 22:00',
    '[{"start":"2025-01-02T10:00","end":"2025-01-02T11:00"}]', '오늘 메모')
  returning * into today_log;

  valid_changes := jsonb_build_array(
    jsonb_build_object('id', last_night.id, 'expected_version', last_night.updated_at,
      'date', last_night.date, 'bed_time', '2025-01-01T22:30', 'wake_time', '2025-01-02T08:00',
      'naps', last_night.naps, 'memo', '새 메모'),
    jsonb_build_object('id', today_log.id, 'expected_version', today_log.updated_at,
      'date', today_log.date, 'bed_time', today_log.bed_time, 'memo', today_log.memo,
      'naps', '[{"start":"2025-01-02T13:30","end":"2025-01-02T14:40"}]'::jsonb)
  );

  changes := jsonb_set(valid_changes, '{1,expected_version}', to_jsonb(today_log.updated_at - interval '1 second'));
  begin
    perform public.save_home_sleep(child, changes);
    raise exception 'stale second row accepted';
  exception when sqlstate 'PT409' then null;
  end;
  if not exists (select 1 from public.sleep_logs where id = last_night.id and updated_at = last_night.updated_at and memo is null) then
    raise exception 'first row was changed after version conflict';
  end if;

  changes := jsonb_set(valid_changes, '{1,naps}', '[{"start":"2025-01-01T13:30","end":"2025-01-01T14:40"}]');
  begin
    perform public.save_home_sleep(child, changes);
    raise exception 'wrong nap date accepted';
  exception when check_violation then null;
  end;
  if not exists (select 1 from public.sleep_logs where id = last_night.id and updated_at = last_night.updated_at and memo is null) then
    raise exception 'first row was changed after validation failure';
  end if;

  select count(*) into saved_count from public.save_home_sleep(child, valid_changes);
  if saved_count <> 2 then raise exception 'two rows were not saved'; end if;
  if not exists (select 1 from public.sleep_logs where id = last_night.id and naps = last_night.naps and memo = '새 메모')
    or not exists (select 1 from public.sleep_logs where id = today_log.id and bed_time = today_log.bed_time
      and memo = today_log.memo and naps->0->>'start' = '2025-01-02T13:30') then
    raise exception 'date-specific sleep update did not preserve other values';
  end if;

  -- 현재 버전을 보내더라도 소유권이 다른 행에는 쓸 수 없어야 한다.
  select * into last_night from public.sleep_logs where id = last_night.id;
  select * into today_log from public.sleep_logs where id = today_log.id;
  changes := jsonb_set(valid_changes, '{0,expected_version}', to_jsonb(last_night.updated_at));
  changes := jsonb_set(changes, '{1,expected_version}', to_jsonb(today_log.updated_at));
  perform set_config('request.jwt.claim.sub', current_setting('qa.home_sleep_other_owner'), true);
  begin
    perform public.save_home_sleep(child, changes);
    raise exception 'another account could write';
  exception when sqlstate 'PT409' then null;
  end;
end;
$$;
reset role;
rollback;
