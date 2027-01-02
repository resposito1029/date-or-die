-- The guest list also says who ticked event news and when, for the mailing-list export.
-- Banned emails are marked, so they stay off every mailing list.
drop function public.organiser_guests();
create function public.organiser_guests()
returns table (user_id uuid, email text, first_name text, age smallint, gender text, gender_text text,
               open_to text[], age_min smallint, age_max smallint, joined_at timestamptz,
               ticket_id uuid, tier text, price_cents int, status text, news_opt_in_at timestamptz, banned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  return query
    select p.user_id, u.email::text, p.first_name, p.age, p.gender, p.gender_text,
           p.open_to, p.age_min, p.age_max, p.created_at, t.id, t.tier, t.price_cents, t.status,
           p.news_opt_in_at, exists (select 1 from public.bans b where b.email = lower(u.email))
    from public.profiles p
    join auth.users u on u.id = p.user_id
    left join public.tickets t on t.user_id = p.user_id
      and t.night_id = (select n.id from public.nights n order by n.is_open desc, n.id desc limit 1)
    order by p.created_at desc;
end $$;
revoke execute on function public.organiser_guests() from public, anon;
grant execute on function public.organiser_guests() to authenticated;
