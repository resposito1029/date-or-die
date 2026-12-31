-- Door check-in. The photo answer is stored with the check-in, so nobody gets in without being asked.
alter table public.tickets
  add column checked_in_at timestamptz,
  add column photo_ok boolean,
  add column photo_asked_at timestamptz,
  add constraint asked_at_check_in check (checked_in_at is null or (photo_ok is not null and photo_asked_at is not null));

-- Door staff can use the check-in page until a set time. Organisers always can.
create table public.door_staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null
);
alter table public.door_staff enable row level security;
revoke all on public.door_staff from anon, authenticated;

create function private.is_door() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.door_staff where user_id = (select auth.uid()) and until > now())
$$;

create function private.current_night() returns int
language sql stable security definer set search_path = '' as $$
  select id from public.nights order by is_open desc, id desc limit 1
$$;

-- Emails go to organisers only.
create function public.door_guests()
returns table (user_id uuid, ticket_id uuid, first_name text, age smallint, email text,
               paid boolean, checked_in_at timestamptz, photo_ok boolean, for_organiser boolean)
language plpgsql stable security definer set search_path = '' as $$
declare org boolean := private.is_organiser();
begin
  if not org and not private.is_door() then raise exception 'door_only'; end if;
  return query
    select p.user_id, t.id, p.first_name, p.age, case when org then u.email::text end,
           t.status = 'paid', t.checked_in_at, t.photo_ok, org
    from public.tickets t
    join public.profiles p on p.user_id = t.user_id
    join auth.users u on u.id = t.user_id
    where t.night_id = private.current_night()
    order by lower(p.first_name), p.age, p.user_id;
end $$;

-- photos: true or false checks the guest in with that answer (or changes it), null undoes the check-in.
create function public.door_check_in(ticket uuid, photos boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_organiser() and not private.is_door() then raise exception 'door_only'; end if;
  update public.tickets
     set photo_ok = photos,
         photo_asked_at = case when photos is not null then now() end,
         checked_in_at = case when photos is not null then coalesce(checked_in_at, now()) end
   where id = ticket and night_id = private.current_night() and user_id is not null and status = 'paid';
  if not found then raise exception 'no_paid_ticket'; end if;
end $$;

-- Door staff see selfies of tonight's paid guests, nobody else's.
create function private.door_sees_selfie(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_door() and exists (
    select 1 from public.tickets t
    where t.user_id::text || '/selfie.jpg' = path and t.status = 'paid' and t.night_id = private.current_night())
$$;
create policy "selfie: door staff, paid guests" on storage.objects for select to authenticated
  using (bucket_id = 'selfies' and private.door_sees_selfie(name));

revoke execute on function public.door_guests(), public.door_check_in(uuid, boolean),
  private.is_door(), private.current_night(), private.door_sees_selfie(text) from public, anon, authenticated;
grant execute on function public.door_guests(), public.door_check_in(uuid, boolean),
  private.door_sees_selfie(text) to authenticated;
