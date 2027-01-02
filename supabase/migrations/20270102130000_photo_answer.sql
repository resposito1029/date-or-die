-- Photo yes or no, asked at sign-up. Null means not asked yet; the door then asks.
alter table public.profiles add column photo_ok boolean, add column photo_asked_at timestamptz;

-- The server sets the time. A no also reaches check-ins already made; a later yes never rewrites an earlier night.
create function private.photo_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.photo_asked_at := case when new.photo_ok is not null then now() end;
    return new;
  end if;
  new.photo_asked_at := case when new.photo_ok is null then null
    when new.photo_ok is distinct from old.photo_ok then now() else old.photo_asked_at end;
  if new.photo_ok is not true and old.photo_ok then
    update public.tickets set photo_ok = false, photo_asked_at = now()
     where user_id = old.user_id and checked_in_at is not null and photo_ok;
  end if;
  return new;
end $$;
create trigger photo_answer before insert or update on public.profiles
  for each row execute function private.photo_answer();
revoke execute on function private.photo_answer() from public, anon, authenticated;

-- Check-in shows the sign-up answer.
drop function public.door_guests();
create function public.door_guests()
returns table (user_id uuid, ticket_id uuid, first_name text, age smallint, email text,
               paid boolean, checked_in_at timestamptz, photo_ok boolean, for_organiser boolean, photo_signup boolean)
language plpgsql stable security definer set search_path = '' as $$
declare org boolean := private.is_organiser();
begin
  if not org and not private.is_door() then raise exception 'door_only'; end if;
  return query
    select p.user_id, t.id, p.first_name, p.age, case when org then u.email::text end,
           t.status = 'paid', t.checked_in_at, t.photo_ok, org, p.photo_ok
    from public.tickets t
    join public.profiles p on p.user_id = t.user_id
    join auth.users u on u.id = t.user_id
    where t.night_id = private.current_night()
    order by lower(p.first_name), p.age, p.user_id;
end $$;
revoke execute on function public.door_guests() from public, anon;
grant execute on function public.door_guests() to authenticated;
