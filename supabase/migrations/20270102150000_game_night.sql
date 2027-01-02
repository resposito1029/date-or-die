-- The night itself: numbers at the door, a ranked list per guest, two hunts, two dates, one clock.
-- Everything lives in the private schema. Guests and crew only reach it through the functions at the end.

-- ---- who fits whom. Same rules as matching/rules.js on the matching branch.
create function private.closeness(a jsonb, b jsonb) returns int
language sql immutable set search_path = '' as $$
  with w(q, weight, line) as (values
    ('recharging', 1, '{"alone":0,"one_or_two":1,"depends":1.5,"group":3}'::jsonb),
    ('pace', 1, '{"planned":0,"mix":1,"spontaneous":2}'),
    ('values', 3, null), ('conflict', 2, null), ('fun', 0.5, null), ('care', 1, null), ('future', 1, null),
    ('home', 1, '{"daily_tidy":0,"weekly_tidy":1,"own_way":2,"relaxed":3}'),
    ('smoking', 1, '{"never":0,"occasionally":1,"regularly":2}'),
    ('drugs', 1, '{"never":0,"occasionally":1,"regularly":2}'),
    ('nightlife', 1, '{"rarely":0,"now_and_then":1,"often":2,"most_weekends":3}'))
  select round(1000 * sum(weight * case
      when line is null then (a ->> q = b ->> q)::int
      else 1 - abs((line ->> (a ->> q))::numeric - (line ->> (b ->> q))::numeric)
             / (select max(v::numeric) from jsonb_each_text(line) e(k, v)) end) / sum(weight))::int
  from w
$$;

-- How far a's own limits must be widened before b fits: 0 not at all, 1 three years on age,
-- 2 smoking, drugs and nightlife. Null = never: gender, the under-22 rule and what someone is looking for don't move.
create function private.need(a public.profiles, b public.profiles) returns int
language sql immutable set search_path = '' as $$
  select case
    when not b.gender = any (a.open_to) then null
    when least(a.age, b.age) < 22 and greatest(a.age, b.age) > 22 then null
    when (a.answers ->> 'intent', b.answers ->> 'intent') in (('long_term', 'monogamy_for_now'), ('monogamy_for_now', 'long_term')) then null
    when b.age < a.age_min - 3 or b.age > a.age_max + 3 then null
    when exists (select 1 from jsonb_each(a.strikes) s where s.value ? (b.answers ->> s.key)) then 2
    when b.age < a.age_min or b.age > a.age_max then 1
    else 0 end
$$;
create function private.kids_clash(a jsonb, b jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select (a ->> 'kids', b ->> 'kids') in (('yes', 'no'), ('no', 'yes'))
$$;

-- ---- before the night: at least three people must fit before someone can pay
create function private.fit_count(uid uuid, only_paid boolean) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.profiles me
  join public.tickets t on t.night_id = private.current_night() and t.user_id <> me.user_id and (t.status = 'paid' or not only_paid)
  join public.profiles o on o.user_id = t.user_id
  where me.user_id = uid and private.need(me, o) = 0 and private.need(o, me) = 0
    and not private.kids_clash(me.answers, o.answers)
$$;
create function public.my_fits() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.fit_count((select auth.uid()), false) >= 3
$$;
create function public.organiser_fits() returns table (user_id uuid, fits int, fits_paid int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  return query
    with g as (select p, t.status from public.tickets t join public.profiles p on p.user_id = t.user_id
               where t.night_id = private.current_night()),
    ok as (select (a.p).user_id x, (b.p).user_id y, a.status sx, b.status sy from g a join g b on (a.p).user_id < (b.p).user_id
           where private.need(a.p, b.p) = 0 and private.need(b.p, a.p) = 0 and not private.kids_clash((a.p).answers, (b.p).answers)),
    both_ways as (select x u, sy s from ok union all select y, sx from ok)
    select (g.p).user_id, count(f.u)::int, count(f.u) filter (where f.s = 'paid')::int
    from g left join both_ways f on f.u = (g.p).user_id group by 1;
end $$;

-- ---- the door gives out numbers, in the order people come in
alter table public.tickets add column number int check (number > 0);
create unique index tickets_number on public.tickets (night_id, number);

drop function public.door_check_in(uuid, boolean);
create function public.door_check_in(ticket uuid, photos boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.is_organiser() and not private.is_door() then raise exception 'door_only'; end if;
  perform 1 from public.nights where id = private.current_night() for update; -- two doors, one queue of numbers
  -- An undone check-in keeps its number: the placard may already be around someone's neck.
  update public.tickets t
     set photo_ok = photos,
         photo_asked_at = case when photos is not null then now() end,
         checked_in_at = case when photos is not null then coalesce(t.checked_in_at, now()) end,
         number = coalesce(t.number, (select coalesce(max(x.number), 0) + 1 from public.tickets x where x.night_id = t.night_id))
   where t.id = ticket and t.night_id = private.current_night() and t.user_id is not null and t.status = 'paid'
   returning t.number into n;
  if not found then raise exception 'no_paid_ticket'; end if;
  return n;
end $$;

drop function public.door_guests();
create function public.door_guests()
returns table (user_id uuid, ticket_id uuid, first_name text, age smallint, email text, paid boolean,
               checked_in_at timestamptz, photo_ok boolean, for_organiser boolean, photo_signup boolean, number int)
language plpgsql stable security definer set search_path = '' as $$
declare org boolean := private.is_organiser();
begin
  if not org and not private.is_door() then raise exception 'door_only'; end if;
  return query
    select p.user_id, t.id, p.first_name, p.age, case when org then u.email::text end,
           t.status = 'paid', t.checked_in_at, t.photo_ok, org, p.photo_ok, t.number
    from public.tickets t
    join public.profiles p on p.user_id = t.user_id
    join auth.users u on u.id = t.user_id
    where t.night_id = private.current_night()
    order by lower(p.first_name), p.age, p.user_id;
end $$;

-- ---- the game
-- Three clocks: the hunt for everyone, then one for the couples of each hunt.
create table private.stages (track text, stage text, seconds int, next text, primary key (track, stage));
insert into private.stages values
  ('hunt', 'wait', null, 'intro'),      -- no seconds = waits for Bobby
  ('hunt', 'intro', null, 'hunt1'),
  ('hunt', 'hunt1', 30 * 60, 'result'),
  ('hunt', 'result', 5 * 60, 'hunt2'),
  ('hunt', 'hunt2', 20 * 60, 'over'),
  ('hunt', 'over', null, null);
insert into private.stages select t, s.* from unnest(array['couples1', 'couples2']) t cross join (values
  ('walk', 5 * 60, 'date1'), ('date1', 20 * 60, 'answer1'), ('answer1', 60, 'hold1'), ('hold1', 120, 'date2'),
  ('date2', 15 * 60, 'answer2'), ('answer2', 60, 'hold2'), ('hold2', 120, 'done'), ('done', null, null)) s;

create table private.clock (
  night_id int references public.nights (id), track text, stage text not null,
  started_at timestamptz not null, ends_at timestamptz,
  primary key (night_id, track), foreign key (track, stage) references private.stages (track, stage));
create table private.players (
  night_id int references public.nights (id), user_id uuid references auth.users (id) on delete cascade,
  number int not null, level int not null default 0, left_at timestamptz, feedback_at timestamptz,
  primary key (night_id, user_id), unique (night_id, number));
create table private.pairs (
  night_id int references public.nights (id),
  a uuid references auth.users (id) on delete cascade, b uuid references auth.users (id) on delete cascade,
  need_a int not null, need_b int not null, kids boolean not null, score int not null, fits boolean not null default false,
  primary key (night_id, a, b), check (a < b));
create table private.taps (
  night_id int references public.nights (id), hunt int,
  from_id uuid references auth.users (id) on delete cascade, to_id uuid references auth.users (id) on delete cascade,
  yes boolean, -- null = maybe: only a note for the guest, it never makes a couple
  at timestamptz not null default clock_timestamp(),
  primary key (night_id, hunt, from_id, to_id));
create table private.couples (
  id int primary key generated always as identity, night_id int not null references public.nights (id), hunt int not null,
  a uuid references auth.users (id) on delete cascade, b uuid references auth.users (id) on delete cascade,
  round int not null default 1, ended boolean not null default false);
create index couples_night on private.couples (night_id);
create table private.choices (
  couple_id int references private.couples (id) on delete cascade, round int,
  user_id uuid references auth.users (id) on delete cascade, yes boolean not null, primary key (couple_id, round, user_id));
-- These two outlive the night and name nobody.
create table private.totals (night_id int primary key references public.nights (id), counts jsonb not null, saved_at timestamptz not null default now());
create table private.feedback (id int primary key generated always as identity, night_id int references public.nights (id), score int not null, words text);

create function private.live_players(night int) returns setof private.players
language sql stable set search_path = '' as $$
  select p from private.players p where p.night_id = night and p.left_at is null
    and not exists (select 1 from private.couples c where c.night_id = night and p.user_id in (c.a, c.b))
$$;

-- Fewer than three free names a guest hasn't turned down? Then their own limits widen, step by step.
-- Runs when the garden opens, and again before the second hunt, when many names have left as couples.
create function private.widen(night int) returns void
language plpgsql set search_path = '' as $$
begin
  for lvl in 0..3 loop
    update private.players p set level = greatest(p.level, lvl)
     where lvl > 0 and p.night_id = night and p.user_id in (select user_id from private.live_players(night))
       and (select count(*) from private.pairs r
              join private.live_players(night) o on o.user_id = case when r.a = p.user_id then r.b else r.a end
             where r.night_id = night and r.fits and p.user_id in (r.a, r.b)
               and not exists (select 1 from private.taps x where x.night_id = night and x.from_id = p.user_id and x.to_id = o.user_id and not x.yes)) < 3;
    update private.pairs r set fits = r.need_a <= x.level and r.need_b <= y.level and (not r.kids or greatest(x.level, y.level) >= 3)
      from private.players x, private.players y
     where r.night_id = night and x.night_id = night and y.night_id = night and x.user_id = r.a and y.user_id = r.b;
  end loop;
end $$;

-- Everyone checked in gets a list.
create function private.build_lists(night int) returns void
language plpgsql set search_path = '' as $$
begin
  delete from private.pairs where night_id = night;
  delete from private.players where night_id = night;
  insert into private.players (night_id, user_id, number)
    select night, t.user_id, t.number from public.tickets t join public.profiles p on p.user_id = t.user_id
    where t.night_id = night and t.status = 'paid' and t.checked_in_at is not null and p.matching_consent_at is not null;
  insert into private.pairs (night_id, a, b, need_a, need_b, kids, score)
    select night, x.user_id, y.user_id, n.x, n.y, private.kids_clash(x.answers, y.answers), private.closeness(x.answers, y.answers)
    from private.players pa join private.players pb on pb.night_id = night and pa.user_id < pb.user_id
    join public.profiles x on x.user_id = pa.user_id join public.profiles y on y.user_id = pb.user_id
    cross join lateral (select private.need(x, y) x, private.need(y, x) y) n
    where pa.night_id = night and n.x is not null and n.y is not null;
  perform private.widen(night);
end $$;

-- Two yeses make a couple, earliest first. Nobody can be in two.
create function private.mutual(night int, h int) returns table (a uuid, b uuid)
language plpgsql stable set search_path = '' as $$
declare r record; taken uuid[] := '{}';
begin
  for r in
    select x.from_id p, x.to_id q from private.taps x
    join private.taps y on y.night_id = night and y.hunt = h and y.from_id = x.to_id and y.to_id = x.from_id and y.yes
    where x.night_id = night and x.hunt = h and x.yes and x.from_id < x.to_id
      and x.from_id in (select user_id from private.live_players(night)) and x.to_id in (select user_id from private.live_players(night))
    order by greatest(x.at, y.at)
  loop
    if r.p = any (taken) or r.q = any (taken) then continue; end if;
    taken := taken || r.p || r.q; a := r.p; b := r.q; return next;
  end loop;
end $$;

create function private.hunt_now(night int) returns int
language sql stable set search_path = '' as $$
  select case stage when 'hunt1' then 1 when 'hunt2' then 2 end from private.clock where night_id = night and track = 'hunt'
$$;

-- A hunt ends early at this many couples, so that at most 40% of the people who started the first hunt
-- are in a couple after both hunts, and at least 60% end in the Dead Pool. The first hunt stops at 30%, which
-- leaves room for the second. Always at least one, so a rehearsal with a few friends still works.
create function private.early_bell(night int) returns int
language sql stable set search_path = '' as $$
  select greatest(1, case private.hunt_now(night) when 1 then floor(p.n * 0.15)
    else floor(p.n * 0.2) - (select count(*) from private.couples where night_id = night and hunt = 1) end)::int
  from (select count(*) n from private.players where night_id = night) p
$$;

create function private.save_totals(night int) returns void
language sql set search_path = '' as $$
  insert into private.totals (night_id, counts)
  select night, jsonb_build_object(
    'players', (select count(*) from private.players where night_id = night),
    'couples1', count(*) filter (where hunt = 1), 'couples2', count(*) filter (where hunt = 2),
    'past1', count(*) filter (where round = 2), 'survived', count(*) filter (where round = 2 and not ended))
  from private.couples where night_id = night
  on conflict (night_id) do update set counts = excluded.counts, saved_at = now()
$$;

-- Moves one clock to a stage and does what belongs to it.
create function private.enter(night int, trk text, stg text, at timestamptz) returns void
language plpgsql set search_path = '' as $$
declare h int := case when trk = 'couples1' or stg = 'result' then 1 else 2 end;
begin
  insert into private.clock (night_id, track, stage, started_at, ends_at)
    select night, trk, stg, at, at + make_interval(secs => s.seconds) from private.stages s where s.track = trk and s.stage = stg
    on conflict (night_id, track) do update set stage = excluded.stage, started_at = excluded.started_at, ends_at = excluded.ends_at;
  if stg = 'hunt1' then
    perform private.build_lists(night);
  elsif stg = 'hunt2' then
    -- Maybes are kept for the second hunt. A yes or no has to be given again.
    insert into private.taps (night_id, hunt, from_id, to_id, yes, at) select x.night_id, 2, x.from_id, x.to_id, null, x.at from private.taps x
      where x.night_id = night and x.hunt = 1 and x.yes is null;
    perform private.widen(night);
  elsif stg in ('result', 'over') then
    insert into private.couples (night_id, hunt, a, b) select night, h, m.a, m.b from private.mutual(night, h) m;
    perform private.enter(night, 'couples' || h, case when exists (select 1 from private.couples where night_id = night and hunt = h) then 'walk' else 'done' end, at);
  elsif stg in ('hold1', 'hold2') then
    -- No answer counts as a no.
    update private.couples c set ended = true
     where c.night_id = night and c.hunt = h and not c.ended
       and (select count(*) from private.choices x where x.couple_id = c.id and x.round = c.round and x.yes) < 2;
  elsif stg = 'date2' then
    update private.couples set round = 2 where night_id = night and hunt = h and not ended;
    if not found then perform private.enter(night, trk, 'done', at); end if;
  end if;
  if (select count(*) = 3 from private.clock where night_id = night and stage in ('over', 'done')) then perform private.save_totals(night); end if;
end $$;

-- Every page that looks at the clock also keeps it running, so the night needs no server of its own.
create function private.tick(night int) returns void
language plpgsql set search_path = '' as $$
declare c private.clock;
begin
  if not exists (select 1 from private.clock where night_id = night and ends_at <= now()) then return; end if;
  perform 1 from public.nights where id = night for update;
  loop
    select * into c from private.clock where night_id = night and ends_at <= now() order by ends_at limit 1;
    exit when not found;
    perform private.enter(night, c.track, (select next from private.stages where track = c.track and stage = c.stage), c.ends_at);
  end loop;
end $$;

-- What one guest's page shows. crew = true leaves out what the guest tapped.
create function private.night_view(night int, uid uuid, crew boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  t public.tickets; me private.players; c private.couples; k private.clock; h private.clock;
  other uuid; mine boolean; v jsonb; state text; n_other int; hn int; taken uuid[];
begin
  perform private.tick(night);
  select * into t from public.tickets where night_id = night and user_id = uid;
  if t.id is null or t.status <> 'paid' then return jsonb_build_object('state', 'no_ticket'); end if;
  if t.checked_in_at is null then return jsonb_build_object('state', 'ticket', 'ticket', t.id); end if;
  select * into h from private.clock where night_id = night and track = 'hunt';
  v := jsonb_build_object('number', t.number, 'now', clock_timestamp());
  if h.stage is null or h.stage in ('wait', 'intro') then return v || jsonb_build_object('state', coalesce(h.stage, 'wait')); end if;

  select * into me from private.players where night_id = night and user_id = uid;
  if me.user_id is null then return v || '{"state":"party"}'; end if;
  v := v || jsonb_build_object('feedback', me.feedback_at is not null,
    'over', (select count(*) = 3 from private.clock where night_id = night and stage in ('over', 'done')));
  if me.left_at is not null then return v || '{"state":"left"}'; end if;

  select * into c from private.couples where night_id = night and uid in (a, b);
  if c.id is null then
    if h.stage not in ('hunt1', 'hunt2') then
      return v || jsonb_build_object('state', case h.stage when 'result' then 'second_chance' else 'dead' end, 'ends_at', h.ends_at);
    end if;
    hn := private.hunt_now(night);
    v := v || jsonb_build_object('hunt', hn, 'ends_at', h.ends_at);
    -- Two yeses are a couple from that moment. Both hear it at once, and everyone else sees the numbers crossed out.
    select array_agg(x), max(case when m.a = uid then m.b::text when m.b = uid then m.a::text end)::uuid into taken, other
      from private.mutual(night, hn) m cross join lateral (values (m.a), (m.b)) z(x);
    if other is not null then
      return v || jsonb_build_object('state', 'paired', 'partner', (select number from private.players where night_id = night and user_id = other));
    end if;
    return v || jsonb_build_object('state', 'hunt', 'wider', me.level > 0,
      'list', (select coalesce(jsonb_agg(jsonb_build_object('number', l.number, 'score', l.score, 'taken', l.taken,
                   'tap', case when not crew and l.tapped then case l.yes when true then 'yes' when false then 'no' else 'maybe' end end)
                 order by l.gone, l.score desc, l.number), '[]')
               from (select o.number, r.score, x.yes, x.to_id is not null tapped, cc.id is not null gone, cc.id is not null or o.user_id = any (coalesce(taken, '{}')) taken
                     from private.pairs r
                     join private.players o on o.night_id = night and o.left_at is null and o.user_id = case when r.a = uid then r.b else r.a end
                     left join private.couples cc on cc.night_id = night and o.user_id in (cc.a, cc.b)
                     left join private.taps x on x.night_id = night and x.hunt = case when cc.id is null then hn else 1 end and x.from_id = uid and x.to_id = o.user_id
                     -- Someone from a first-hunt couple only stays visible to those who might still look for them.
                     where r.night_id = night and r.fits and uid in (r.a, r.b) and (cc.id is null or (x.to_id is not null and x.yes is distinct from false))) l));
  end if;

  select * into k from private.clock where night_id = night and track = 'couples' || c.hunt;
  other := case when c.a = uid then c.b else c.a end;
  select number into n_other from private.players where night_id = night and user_id = other;
  select yes into mine from private.choices where couple_id = c.id and round = c.round and user_id = uid;
  state := case
    when k.stage = 'walk' then 'matched'
    when k.stage in ('date1', 'date2') and not c.ended then 'date'
    when k.stage in ('answer1', 'answer2') and not c.ended then 'answer'
    when coalesce(mine, false) = false then case when mine is null then 'no_answer' else 'said_no' end
    -- Everyone who said yes reads the same line for two minutes, so the wait gives nothing away.
    when k.stage = 'hold' || c.round then 'hold'
    when c.ended then 'dead'
    else 'survived' end;
  return v || jsonb_build_object('state', state, 'partner', n_other, 'round', c.round, 'hunt', c.hunt,
    'ends_at', case when state in ('matched', 'date', 'answer', 'hold') then k.ends_at end,
    'outside', t.number > n_other, 'yes', case when not crew then mine end);
end $$;

-- say: yes, no, maybe, or null to take it back.
create function private.tap(night int, uid uuid, other int, say text) returns void
language plpgsql set search_path = '' as $$
declare h int; oid uuid;
begin
  perform private.tick(night);
  -- Taps queue behind the bell, so none slips in after it.
  perform 1 from public.nights where id = night for update;
  h := private.hunt_now(night);
  if h is null then raise exception 'hunt_closed'; end if;
  select o.user_id into oid from private.live_players(night) o join private.live_players(night) me on me.user_id = uid
    join private.pairs r on r.night_id = night and r.fits and r.a = least(uid, o.user_id) and r.b = greatest(uid, o.user_id)
    where o.number = other;
  if oid is null then raise exception 'not_on_list'; end if;
  if say not in ('yes', 'no', 'maybe') then raise exception 'bad_tap'; end if;
  if exists (select 1 from private.mutual(night, h) m where uid in (m.a, m.b) or oid in (m.a, m.b)) then raise exception 'taken'; end if;
  if say is null then
    delete from private.taps where night_id = night and hunt = h and from_id = uid and to_id = oid;
  else
    insert into private.taps (night_id, hunt, from_id, to_id, yes) values (night, h, uid, oid, case say when 'yes' then true when 'no' then false end)
      on conflict (night_id, hunt, from_id, to_id) do update set yes = excluded.yes, at = excluded.at where taps.yes is distinct from excluded.yes;
  end if;
  if (select count(*) from private.mutual(night, h)) >= private.early_bell(night) then
    perform private.enter(night, 'hunt', case h when 1 then 'result' else 'over' end, now());
  end if;
end $$;

create function private.answer(night int, uid uuid, say boolean) returns void
language plpgsql set search_path = '' as $$
declare c private.couples; k private.clock;
begin
  perform private.tick(night);
  perform 1 from public.nights where id = night for update;
  select * into c from private.couples where night_id = night and uid in (a, b) and not ended;
  select * into k from private.clock where night_id = night and track = 'couples' || c.hunt;
  if c.id is null or k.stage not in ('answer1', 'answer2') then raise exception 'not_now'; end if;
  insert into private.choices values (c.id, c.round, uid, say) on conflict (couple_id, round, user_id) do update set yes = excluded.yes;
end $$;

-- Leaving the game is always possible. Inside a couple it counts as a no, and the partner hears it like any other no.
create function private.leave(night int, uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update private.players set left_at = now() where night_id = night and user_id = uid and left_at is null;
  insert into private.choices select c.id, c.round, uid, false from private.couples c where c.night_id = night and uid in (c.a, c.b) and not c.ended
    on conflict (couple_id, round, user_id) do update set yes = false;
end $$;
create function private.consent_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.matching_consent_at is not null and new.matching_consent_at is null then
    perform private.leave(private.current_night(), old.user_id);
    delete from private.pairs where old.user_id in (a, b);
    delete from private.taps where old.user_id in (from_id, to_id);
  end if;
  return null;
end $$;
create trigger consent_gone after update on public.profiles for each row execute function private.consent_gone();

-- ---- guests
create function public.my_night() returns jsonb
language sql security definer set search_path = '' as $$ select private.night_view(private.current_night(), (select auth.uid()), false) $$;
create function public.my_tap(other int, say text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.tap(private.current_night(), auth.uid(), other, say); return public.my_night(); end $$;
create function public.my_answer(yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.answer(private.current_night(), auth.uid(), yes); return public.my_night(); end $$;
create function public.my_leave() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.leave(private.current_night(), auth.uid()); return public.my_night(); end $$;
-- Saved without a name. The player row only remembers that it was sent.
create function public.my_feedback(score int, words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if score not between 1 and 5 or char_length(words) > 1000 then raise exception 'bad_feedback'; end if;
  update private.players set feedback_at = now() where night_id = private.current_night() and user_id = auth.uid() and feedback_at is null;
  if found then insert into private.feedback (night_id, score, words) values (private.current_night(), score, nullif(btrim(words), '')); end if;
  return public.my_night();
end $$;

-- ---- crew: Bobby and the gatekeeper
alter table public.door_staff add column gate boolean not null default false;
create function private.is_gate() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_organiser() or exists (select 1 from public.door_staff where user_id = (select auth.uid()) and gate and until > now())
$$;

create function public.game_board() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare night int := private.current_night(); h int;
begin
  if not private.is_gate() then raise exception 'crew_only'; end if;
  perform private.tick(night);
  h := private.hunt_now(night);
  return jsonb_build_object('organiser', private.is_organiser(), 'now', clock_timestamp(),
    'clocks', (select coalesce(jsonb_object_agg(track, jsonb_build_object('stage', stage, 'ends_at', ends_at)), '{}') from private.clock where night_id = night),
    'checked_in', (select count(*) from public.tickets where night_id = night and checked_in_at is not null),
    'paid', (select count(*) from public.tickets where night_id = night and status = 'paid'),
    'hunting', (select count(*) from private.live_players(night)),
    'mutual', case when h is not null then (select count(*) from private.mutual(night, h)) end,
    'bell_at', case when h is not null then private.early_bell(night) end,
    'short', (select count(*) from private.players p where p.night_id = night and
      (select count(*) from private.pairs r where r.night_id = night and r.fits and p.user_id in (r.a, r.b)) < 3),
    -- During the two minutes after an answer the board doesn't say which couples ended.
    'couples', (select coalesce(jsonb_agg(jsonb_build_object('hunt', c.hunt, 'a', least(x.number, y.number), 'b', greatest(x.number, y.number), 'round', c.round,
        'ended', c.ended and k.stage <> 'hold' || c.round) order by c.hunt, least(x.number, y.number)), '[]')
      from private.couples c join private.players x on x.night_id = night and x.user_id = c.a join private.players y on y.night_id = night and y.user_id = c.b
      join private.clock k on k.night_id = night and k.track = 'couples' || c.hunt where c.night_id = night),
    'totals', (select counts from private.totals where night_id = night),
    'feedback', case when private.is_organiser() then (select jsonb_agg(jsonb_build_object('score', score, 'words', words)) from private.feedback where night_id = night) end);
end $$;

-- For a guest with a dead phone: the gatekeeper reads their page and taps for them.
create function private.by_number(n int) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid;
begin
  if not private.is_gate() then raise exception 'crew_only'; end if;
  select user_id into uid from public.tickets where night_id = private.current_night() and number = n;
  if uid is null then raise exception 'no_such_number'; end if;
  return uid;
end $$;
create function public.crew_guest(n int) returns jsonb
language sql security definer set search_path = '' as $$ select private.night_view(private.current_night(), private.by_number(n), true) $$;
create function public.crew_tap(n int, other int, say text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.tap(private.current_night(), private.by_number(n), other, say); return public.crew_guest(n); end $$;
create function public.crew_answer(n int, yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.answer(private.current_night(), private.by_number(n), yes); return public.crew_guest(n); end $$;
create function public.crew_leave(n int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform private.leave(private.current_night(), private.by_number(n)); return public.crew_guest(n); end $$;

-- Bobby's bell. from_stage makes a second press on the same button do nothing.
create function public.game_next(trk text, from_stage text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare night int := private.current_night(); now_at text; nxt text;
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  perform private.tick(night);
  perform 1 from public.nights where id = night for update;
  select stage into now_at from private.clock where night_id = night and track = trk;
  if coalesce(now_at, 'wait') = from_stage then
    select next into nxt from private.stages where track = trk and stage = from_stage;
    if nxt is not null and (now_at is not null or trk = 'hunt') then perform private.enter(night, trk, nxt, now()); end if;
  end if;
  return public.game_board();
end $$;
create function public.game_more(trk text, minutes int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  update private.clock set ends_at = ends_at + make_interval(mins => least(greatest(minutes, 1), 30)) where night_id = private.current_night() and track = trk;
  return public.game_board();
end $$;
-- After a rehearsal: clears the game, and everyone is checked out again.
create function public.game_reset(word text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare night int := private.current_night();
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  if word is distinct from 'RESET' then raise exception 'type_reset'; end if;
  perform private.erase(night);
  delete from private.totals where night_id = night;
  delete from private.feedback where night_id = night;
  update public.tickets set number = null, checked_in_at = null, photo_ok = null, photo_asked_at = null where night_id = night;
  return public.game_board();
end $$;

-- The screen in the hut: the clock and nothing else. Any logged-in account can open it.
create function public.night_clock() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare night int := private.current_night();
begin
  perform private.tick(night);
  return (select jsonb_build_object('stage', stage, 'ends_at', ends_at, 'now', clock_timestamp()) from private.clock where night_id = night and track = 'hunt');
end $$;

-- ---- 30 days after the night only the totals are left
create function private.erase(night int) returns void
language sql set search_path = '' as $$
  delete from private.couples where night_id = night;
  delete from private.taps where night_id = night;
  delete from private.pairs where night_id = night;
  delete from private.players where night_id = night;
  delete from private.clock where night_id = night;
$$;
create function private.erase_old_nights() returns void
language sql set search_path = '' as $$
  select private.erase(night_id) from (select night_id from private.clock group by 1 having max(started_at) < now() - interval '30 days') n
$$;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('erase-old-nights', '17 4 * * *', 'select private.erase_old_nights()');
  end if;
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('closeness','need','kids_clash','fit_count','live_players','widen','build_lists','mutual','early_bell','save_totals',
             'enter','tick','hunt_now','night_view','tap','answer','leave','consent_gone','is_gate','by_number','erase','erase_old_nights'))
       or (n.nspname = 'public' and p.proname in ('my_fits','organiser_fits','door_check_in','door_guests','my_night','my_tap','my_answer','my_leave','my_feedback',
             'game_board','crew_guest','crew_tap','crew_answer','crew_leave','game_next','game_more','game_reset','night_clock'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    if f::text !~ '^private\.' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
