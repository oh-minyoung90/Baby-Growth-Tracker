-- T-57. Remove one child's records without removing family-wide data.
create function public.delete_child_records(expected_owner_id uuid, target_child_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  next_child uuid;
begin
  if uid is null or expected_owner_id is distinct from uid or target_child_id is null then
    raise exception using errcode='42501', message='delete_auth';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('family:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('meal:' || uid::text, 0));
  perform 1 from public.children where owner_id=uid and id=target_child_id for update;
  if found then
    -- Keep a shared recipe's existing ingredient link when a sibling has the same food.
    update public.recipe_ingredients i
    set food_id = (
      select f.id from public.foods f
      join public.children c on c.id=f.child_id and c.owner_id=f.owner_id
      where f.owner_id=uid and f.child_id<>target_child_id and f.name_key=previous.name_key
      order by c.created_at, c.id limit 1
    )
    from public.foods previous
    where i.owner_id=uid and i.food_id=previous.id and previous.owner_id=uid
      and previous.child_id=target_child_id;

    delete from public.meal_entries where owner_id=uid and child_id=target_child_id;
    delete from public.foods where owner_id=uid and child_id=target_child_id;
    delete from public.sleep_logs where owner_id=uid and child_id=target_child_id;
    delete from public.milestones where owner_id=uid and child_id=target_child_id;
    delete from public.body_measures where owner_id=uid and child_id=target_child_id;
    delete from public.children where owner_id=uid and id=target_child_id;
  end if;
  -- A second submission after a lost response has the same effect.
  select id into next_child from public.children where owner_id=uid order by created_at, id limit 1;
  return next_child;
end;
$$;
revoke all on function public.delete_child_records(uuid, uuid) from public, anon;
grant execute on function public.delete_child_records(uuid, uuid) to authenticated;
