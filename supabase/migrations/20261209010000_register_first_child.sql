-- 개인 웹의 계정당 한 아이 제약을 이용해 첫 등록과 기본 음식 생성을 함께 커밋한다.
create function public.register_first_child(
  p_nickname text, p_birth_date date, p_profile_photo text default null
)
returns public.children
language plpgsql
security invoker
set search_path = ''
as $$
declare
  registered public.children;
begin
  insert into public.children (owner_id, nickname, birth_date, profile_photo)
  values (auth.uid(), p_nickname, p_birth_date, p_profile_photo)
  on conflict (owner_id) do nothing
  returning * into registered;

  if not found then
    raise exception using errcode = '23505', message = 'first_child_exists';
  end if;

  perform public.seed_default_foods();
  return registered;
end;
$$;

revoke all on function public.register_first_child(text, date, text) from public, anon;
grant execute on function public.register_first_child(text, date, text) to authenticated;
