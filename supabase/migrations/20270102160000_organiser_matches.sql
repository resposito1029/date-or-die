-- The backup for when phones or signal fail: everyone's matches and couples in one place, for the organiser only.
-- Only reads. Before the hunt it works the lists out from the paid guests; after that it shows the real ones.
-- Never says what anyone tapped, and like the board it stays quiet about answers during the two-minute wait.
create function public.organiser_matches()
returns table (user_id uuid, number int, checked_in boolean, state text, partner uuid, matches jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare night int := private.current_night(); hunt_stage text; started boolean;
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  select stage into hunt_stage from private.clock where night_id = night and track = 'hunt';
  started := coalesce(hunt_stage, 'wait') not in ('wait', 'intro');
  return query
  with guests as materialized (
    select p, t.number n, t.checked_in_at is not null is_in from public.tickets t join public.profiles p on p.user_id = t.user_id
    where t.night_id = night and t.status = 'paid' and p.matching_consent_at is not null),
  possible as materialized (
    select (x.p).user_id a, (y.p).user_id b, private.closeness((x.p).answers, (y.p).answers) score,
           greatest(need.x, need.y, case when private.kids_clash((x.p).answers, (y.p).answers) then 3 else 0 end) wide
    from guests x join guests y on (x.p).user_id < (y.p).user_id
    cross join lateral (select private.need(x.p, y.p) x, private.need(y.p, x.p) y) need
    where not started and need.x is not null and need.y is not null),
  strict as (select z.u, count(*) n from possible r cross join lateral (values (r.a), (r.b)) z(u) where r.wide = 0 group by 1),
  found as materialized (select m.a, m.b from private.hunt_now(night) hn cross join lateral private.mutual(night, hn) m where hn is not null),
  shown as (
    -- Someone with fewer than three names gets the wider ones too, marked as wider.
    select r.a, r.b, r.score, r.wide, false gone from possible r
      where r.wide = 0 or coalesce((select n from strict where u = r.a), 0) < 3 or coalesce((select n from strict where u = r.b), 0) < 3
    union all
    select r.a, r.b, r.score, 0, exists (select 1 from private.couples c where c.night_id = night and (r.a in (c.a, c.b) or r.b in (c.a, c.b)))
                                 or exists (select 1 from found f where r.a in (f.a, f.b) or r.b in (f.a, f.b))
      from private.pairs r
      join private.players x on x.night_id = night and x.user_id = r.a and x.left_at is null
      join private.players y on y.night_id = night and y.user_id = r.b and y.left_at is null
      where started and r.night_id = night and r.fits),
  lists as (
    select z.u, jsonb_agg(jsonb_build_object('user_id', z.o, 'score', s.score, 'wide', s.wide > 0, 'taken', s.gone) order by s.gone, s.wide, s.score desc, z.o) l
    from shown s cross join lateral (values (s.a, s.b), (s.b, s.a)) z(u, o) group by 1)
  select (g.p).user_id, g.n, g.is_in,
    case
      when not started then case when g.is_in then 'in' else 'not_in' end
      when pl.user_id is null then case when g.is_in then 'party' else 'not_in' end
      when c.id is not null then case
        when c.ended and k.stage <> 'hold' || c.round then 'out'
        when k.stage = 'done' then 'survived'
        when k.stage = 'walk' then 'matched'
        when c.round = 2 then 'last_date' else 'temple' end
      when pl.left_at is not null then 'left'
      when f.a is not null then 'paired'
      when hunt_stage in ('hunt1', 'hunt2') then 'hunting'
      when hunt_stage = 'result' then 'second_chance' else 'dead' end,
    case (g.p).user_id when c.a then c.b when c.b then c.a when f.a then f.b when f.b then f.a end,
    coalesce(lists.l, '[]')
  from guests g
  left join private.players pl on pl.night_id = night and pl.user_id = (g.p).user_id
  left join private.couples c on c.night_id = night and (g.p).user_id in (c.a, c.b)
  left join private.clock k on k.night_id = night and k.track = 'couples' || c.hunt
  left join found f on (g.p).user_id in (f.a, f.b)
  left join lists on lists.u = (g.p).user_id
  order by g.n nulls last, lower((g.p).first_name);
end $$;
revoke execute on function public.organiser_matches() from public, anon;
grant execute on function public.organiser_matches() to authenticated;
