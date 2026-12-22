-- Early bird goes to the first people who pay, so a ticket has no price until it is paid.
alter table public.tickets alter column tier drop not null, alter column price_cents drop not null;
update public.tickets set tier = null, price_cents = null where status = 'reserved';
alter table public.tickets add constraint price_when_paid check (
  case status when 'paid' then tier is not null and price_cents is not null
              else tier is null and price_cents is null end);

-- What the next person to pay for this night is charged.
create function private.next_price(night int) returns table (tier text, price_cents int)
language sql stable security definer set search_path = '' as $$
  select case when p.early then 'early' else 'full' end,
         case when p.early then n.early_cents else n.full_cents end
  from public.nights n
  cross join lateral (
    select count(*) < n.early_places as early from public.tickets t
    where t.night_id = n.id and t.tier = 'early') p
  where n.id = night
$$;

-- What this guest would pay right now. Empty without an unpaid place.
create function public.my_price() returns table (tier text, price_cents int)
language sql stable security definer set search_path = '' as $$
  select p.tier, p.price_cents
  from (select night_id from public.tickets
        where user_id = (select auth.uid()) and status = 'reserved'
        order by created_at desc limit 1) t
  cross join lateral private.next_price(t.night_id) p
$$;

create or replace function public.complete_signup() returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.profiles;
  open_night int;
  t public.tickets;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select * into p from public.profiles where user_id = uid;
  if p.user_id is null or p.terms_accepted_at is null or p.matching_consent_at is null
     or p.first_name is null or p.age is null or p.gender is null
     or (p.gender = 'self_describe' and coalesce(btrim(p.gender_text), '') = '')
     or p.open_to = '{}' or p.age_min is null or p.age_max is null
     or not (p.answers ?& array(select jsonb_object_keys(private.answer_options())))
     or not exists (select 1 from storage.objects
                    where bucket_id = 'selfies' and name = uid::text || '/selfie.jpg')
  then raise exception 'profile_incomplete'; end if;

  if exists (select 1 from public.bans b join auth.users u on lower(u.email) = b.email where u.id = uid)
  then raise exception 'not_allowed'; end if;

  select id into open_night from public.nights where is_open;
  if open_night is null then raise exception 'signups_closed'; end if;

  insert into public.tickets (night_id, user_id) values (open_night, uid)
    on conflict (night_id, user_id) do nothing;
  select * into t from public.tickets where night_id = open_night and user_id = uid;
  return t;
end $$;

create or replace function public.organiser_set_paid(ticket uuid, paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare night int;
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  -- The row lock makes payments queue, so exactly early_places get the early price.
  select n.id into night from public.nights n
    join public.tickets t on t.night_id = n.id where t.id = ticket for update of n;
  if paid then
    update public.tickets t
       set status = 'paid', paid_at = now(), tier = p.tier, price_cents = p.price_cents
      from private.next_price(night) p
     where t.id = ticket and t.status = 'reserved';
  else
    update public.tickets
       set status = 'reserved', paid_at = null, tier = null, price_cents = null
     where id = ticket;
  end if;
end $$;

revoke execute on function private.next_price(int), public.my_price() from public, anon, authenticated;
grant execute on function public.my_price() to authenticated;
