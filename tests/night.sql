-- A whole made-up night with 125 guests, after access.sql (uses its t.* helpers).
\set ON_ERROR_STOP on
reset role;
select setseed(0.42);
update public.nights set is_open = false;
insert into public.nights (name, is_open) values ('Made-up night', true);
insert into auth.users (email) select 'n' || i || '@x' from generate_series(1, 127) i;
create function t.pick(q text) returns text language sql volatile as $$
  select x from jsonb_array_elements_text(private.answer_options() -> q) x order by random() limit 1 $$;
insert into public.profiles (user_id, first_name, age, gender, open_to, age_min, age_max, answers, strikes, terms_accepted_at, matching_consent_at)
  select u.id, upper(left(u.email, 1)) || i, a, g,
    case when random() < .8 then case when g like '%\_man' then array['cis_woman','trans_woman'] else array['cis_man','trans_man'] end when random() < .5 then array['cis_man','trans_man','cis_woman','trans_woman','nb_afab','nb_amab'] else array[g] end,
    greatest(18, a - 7), a + 8,
    jsonb_build_object('recharging', t.pick('recharging'), 'pace', t.pick('pace'), 'values', t.pick('values'), 'conflict', t.pick('conflict'), 'fun', t.pick('fun'),
      'care', t.pick('care'), 'future', t.pick('future'), 'home', t.pick('home'), 'kids', t.pick('kids'), 'smoking', t.pick('smoking'),
      'drugs', t.pick('drugs'), 'nightlife', t.pick('nightlife'), 'intent', t.pick('intent')),
    case when random() < .4 then '{"smoking":["regularly"]}'::jsonb when random() < .2 then '{"drugs":["regularly","occasionally"]}' else '{}' end, now(), now()
  from (select id, email, substr(email, 2, length(email) - 3)::int i, 23 + floor(random() * 18)::int a,
          case when random() < .46 then 'cis_man' when random() < .9 then 'cis_woman' else (array['trans_man','trans_woman','nb_afab','nb_amab'])[1 + floor(random() * 4)::int] end g from auth.users where email like 'n%@x') u;
insert into public.tickets (night_id, user_id) select private.current_night(), id from auth.users where email like 'n%@x';

create function t.as_user(n int) returns void language plpgsql security definer as $$
begin perform set_config('request.jwt.claim.sub', coalesce((select user_id::text from public.tickets where number = n and night_id = private.current_night()), ''), false); end $$;
create function t.skip(trk text) returns void language plpgsql security definer as $$ begin update private.clock set ends_at = now() where track = trk; end $$;
create function t.stage(trk text) returns text language sql security definer as $$ select stage from private.clock where track = trk and night_id = private.current_night() $$;
grant execute on all functions in schema t to authenticated;

set role authenticated;
select t.login('n1@x');
select t.ok((select my_fits is not null from public.my_fits()), 'a guest learns only whether three people fit');
select t.ok((select public.my_night() ->> 'state' = 'no_ticket'), 'unpaid guest has no night page');
select t.fails('select * from public.organiser_fits()', 'organisers_only', 'guest cannot see who fits');
select t.fails('select public.game_board()', 'crew_only', 'guest cannot open the board');
select t.fails('select public.crew_guest(1)', 'crew_only', 'guest cannot read another page');
select t.fails($$select public.game_next('hunt', 'wait')$$, 'organisers_only', 'guest cannot ring the bell');
select t.fails('select * from private.taps', 'permission denied', 'nobody reads the taps table');
select t.fails('select * from private.pairs', 'permission denied', 'nobody reads the pairs table');
select t.fails($$select private.night_view(1, gen_random_uuid(), true)$$, 'permission denied', 'inner functions are closed');
select t.login('org@x');
select t.ok((select count(*) = 127 from public.organiser_fits()), 'organiser sees a count per guest');
select public.organiser_set_paid(ticket_id, true) from public.door_guests();
select t.ok((select bool_and(fits = fits_paid) from public.organiser_fits()), 'paid count catches up');
select public.door_check_in(ticket_id, true) from (select ticket_id from public.door_guests() where first_name not in ('N126', 'N127') order by random()) g;
select t.ok((select count(distinct number) = 125 and max(number) = 125 and min(number) = 1 from public.door_guests() where number is not null), 'numbers 1 to 125, none twice');
create temp table one as select ticket_id, number from public.door_guests() where number = 7;
select public.door_check_in(ticket_id, null) from one;
select t.ok((select public.door_check_in(ticket_id, false) = 7 from one), 'undo and check in again keeps the number');
select t.login('n126@x');
select t.ok((select public.my_night() ->> 'state' = 'ticket' and public.my_night() ->> 'ticket' is not null), 'before check-in the page is a ticket');
select t.as_user(1);
select t.ok((select public.my_night() ->> 'state' = 'wait'), 'after check-in: wait');
select t.fails($$select public.my_tap(2, 'yes')$$, 'hunt_closed', 'no taps before the hunt');

select t.login('org@x');
select public.game_next('hunt', 'wait');
select t.ok((select count(*) >= 125 and bool_and(partner is null) and bool_and(state in ('in', 'not_in')) from public.organiser_matches()), 'backup list: works before the hunt');
create temp table before as select * from public.organiser_matches();
\timing on
select public.game_next('hunt', 'intro');
\timing off
select public.game_next('hunt', 'intro');
select t.ok(t.stage('hunt') = 'hunt1', 'a second press on the same button does nothing');
reset role;
select t.ok(not exists (select 1 from private.pairs r join public.profiles x on x.user_id = r.a join public.profiles y on y.user_id = r.b
  where r.fits and not (x.gender = any (y.open_to) and y.gender = any (x.open_to))), 'nobody is listed for a gender they are not open to');
select t.ok(not exists (select 1 from private.pairs r join private.players p on p.night_id = r.night_id and p.user_id = r.a join private.players q on q.night_id = r.night_id and q.user_id = r.b
  where r.fits and ((r.need_a > p.level) or (r.need_b > q.level))), 'only your own limits widen for you');
select level, count(*) from private.players group by 1 order by 1;
select min(n), percentile_disc(.5) within group (order by n) median, max(n), count(*) filter (where n < 3) short from
  (select count(r.a) n from private.players p left join private.pairs r on r.fits and p.user_id in (r.a, r.b) group by p.user_id) x;
select user_id, number into temp who from private.players; grant select on who to authenticated;
set role authenticated;
select t.login('org@x');
\timing on
create temp table backup as select * from public.organiser_matches();
\timing off
reset role;
select t.ok((select bool_and(jsonb_array_length(b.matches) = (select count(*) from private.pairs r where r.fits and b.user_id in (r.a, r.b))) from backup b join private.players p using (user_id)), 'backup list: everyone has the same names as in the game');
select t.ok((select bool_and(m.value ->> 'user_id' <> b.user_id::text) and count(*) > 0 from backup b cross join jsonb_array_elements(b.matches) m), 'backup list: nobody matches themselves');
select t.ok((select count(*) = 0 from backup b cross join jsonb_array_elements(b.matches) m where b.matches::text ~ 'tap|yes'), 'backup list: no taps');
select t.ok((select count(*) > 0 from before x join private.players p using (user_id) cross join jsonb_array_elements(x.matches) m where not (m.value ->> 'wide')::boolean)
  and not exists (select 1 from before x join private.players p using (user_id) cross join jsonb_array_elements(x.matches) m join private.players o on o.user_id = (m.value ->> 'user_id')::uuid
    where not (m.value ->> 'wide')::boolean and not exists (select 1 from private.pairs r where r.fits and r.a = least(p.user_id, o.user_id) and r.b = greatest(p.user_id, o.user_id))), 'backup list: the one made before the hunt holds up');
set role authenticated; select t.as_user(1);
select t.fails('select * from public.organiser_matches()', 'organisers_only', 'guests cannot open the backup list');
reset role;

-- Everyone talks to a few people on their list. Yes chance is a parameter.
create function t.play(chance float, talks int) returns void language plpgsql security definer as $$
declare r record; h int := private.hunt_now(private.current_night()); n int := private.current_night();
begin
  for r in select p.number x, q.number y from private.pairs f join private.players p on p.user_id = f.a join private.players q on q.user_id = f.b
    where f.fits and f.a in (select user_id from private.live_players(n)) and f.b in (select user_id from private.live_players(n))
    order by f.score * random() desc limit talks loop
    exit when private.hunt_now(n) is distinct from h;
    continue when exists (select 1 from private.mutual(n, h) m join private.players p on p.user_id in (m.a, m.b) where p.number in (r.x, r.y));
    perform t.as_user(r.x); perform public.my_tap(r.y, case when random() < chance then 'yes' when random() < .5 then 'maybe' else 'no' end);
    exit when private.hunt_now(n) is distinct from h;
    perform t.as_user(r.y); perform public.my_tap(r.x, case when random() < chance then 'yes' when random() < .5 then 'maybe' else 'no' end);
  end loop;
end $$;
-- Maybe is only a note. Two yeses are a couple at once, and the rest sees them crossed out.
create temp table m3 as select p.number x, q.number y, (select min(o.number) from private.pairs f2 join private.players o on o.user_id = case when f2.a = p.user_id then f2.b else f2.a end
    where f2.fits and p.user_id in (f2.a, f2.b) and o.user_id <> q.user_id) z
  from private.pairs f join private.players p on p.user_id = f.a join private.players q on q.user_id = f.b where f.fits order by f.score desc limit 1;
grant select on m3 to authenticated;
create function t.item(n int) returns jsonb language sql as $$ select e from jsonb_array_elements(public.my_night() -> 'list') e where (e ->> 'number')::int = n $$;
grant execute on function t.item(int) to authenticated;
set role authenticated;
select t.as_user(x) from m3; select public.my_tap(y, 'maybe') is not null from m3;
select t.ok((select t.item(y) ->> 'tap' = 'maybe' from m3), 'a maybe stays on my own page');
select t.as_user(y) from m3; select public.my_tap(x, 'yes') is not null from m3;
select t.ok((select public.my_night() ->> 'state' = 'hunt' and t.item(x) ->> 'taken' = 'false' from m3), 'yes plus maybe is no couple, and the maybe stays secret');
select t.as_user(x) from m3; select public.my_tap(y, 'yes') is not null from m3;
select t.ok((select public.my_night() @> jsonb_build_object('state', 'paired', 'partner', y) from m3), 'two yeses: a couple at once');
select t.as_user(y) from m3; select t.ok((select public.my_night() @> jsonb_build_object('state', 'paired', 'partner', x) from m3), 'and the other one hears it too');
select t.fails($$select public.my_tap((select x from m3), 'no')$$, 'taken', 'a couple stands until the temple');
select t.as_user(z) from m3; select t.ok((select t.item(x) ->> 'taken' = 'true' and not t.item(x) ? 'partner' from m3), 'others see the number crossed out, not with whom');
select t.fails($$select public.my_tap((select x from m3), 'yes')$$, 'taken', 'nobody can tap a crossed-out number');
select t.login('org@x');
select t.ok((select g.state = 'paired' and o.number = y from m3 join public.organiser_matches() g on g.number = x join public.organiser_matches() o on o.user_id = g.partner), 'backup list: a new couple shows at once');
select t.as_user(z) from m3;
select t.fails($$select public.my_tap((select number from public.tickets limit 1), 'perhaps')$$, '', 'only yes, maybe and no');
reset role;
select t.play(.3, 120);
select t.ok(t.stage('hunt') = 'hunt1', 'the bell stays quiet below the cutoff');
set role authenticated;
select t.login('org@x');
select t.ok((select (b ->> 'mutual')::int < (b ->> 'bell_at')::int and (b ->> 'bell_at')::int = 18 from public.game_board() b), '125 guests: the bell waits for 18 couples');
select public.game_board() - 'couples' - 'now' as board;
reset role; create temp table free1 as select min(number) n from private.live_players(private.current_night()) p where not exists (select 1 from private.mutual(private.current_night(), 1) m where p.user_id in (m.a, m.b));
grant select on free1 to authenticated; set role authenticated;
select t.as_user(n) from free1;
\timing on
select count(public.my_night()) from generate_series(1, 200);
\timing off
select t.ok((select v ->> 'state' = 'hunt' and not v::text ~ 'yes_from|liked' from public.my_night() v), 'the page never says who tapped you');
select t.fails($$select public.my_tap((select n from free1), 'yes')$$, 'not_on_list', 'cannot tap yourself');
select t.fails($$select public.my_tap(999, 'yes')$$, 'not_on_list', 'cannot tap a number off the list');
select t.skip('hunt');
select t.ok((select public.my_night() ->> 'state' in ('matched', 'second_chance')), 'the first page to look rings the bell');
select t.fails($$select public.my_tap(4, 'yes')$$, 'hunt_closed', 'no taps after the bell');
reset role;
select count(*) couples_after_hunt1 from private.couples;
select t.ok((select count(*) = count(distinct x) from (select a x from private.couples union all select b from private.couples) z), 'nobody is in two couples');
set role authenticated;
select t.login('org@x');
select t.ok((select count(*) from public.organiser_matches() where state = 'matched') = (select count(*) * 2 from public.game_board() b cross join jsonb_array_elements(b -> 'couples')), 'backup list: same couples as the board');

-- First couple: one no. Second: both yes. Third: silence.
reset role;
create temp table c as select row_number() over (order by c.id) k, c.id, p.number x, q.number y from private.couples c join private.players p on p.user_id = c.a join private.players q on q.user_id = c.b;
grant select on c to authenticated;
set role authenticated;
select t.skip('couples1'); select public.my_night() is not null;
select t.as_user(x) from c where k = 1;
select t.ok((select public.my_night() ->> 'state' = 'date'), 'temple time');
select t.fails('select public.my_answer(true)', 'not_now', 'no answer before the bell');
select t.skip('couples1');
select t.ok((select public.my_night() ->> 'state' = 'answer'), 'time to answer');
select public.my_answer(false) is not null;
select t.as_user(y) from c where k = 1; select public.my_answer(true) is not null;
select t.as_user(x) from c where k = 2; select public.my_answer(true) is not null;
select t.as_user(y) from c where k = 2; select public.my_answer(true) is not null;
select t.as_user(x) from c where k = 3; select public.my_answer(true) is not null;
select t.skip('couples1');
select t.as_user(x) from c where k = 1; select t.ok((select public.my_night() ->> 'state' = 'said_no'), 'the no walks out first');
select t.as_user(y) from c where k = 1; create temp table h1 as select public.my_night() - 'number' - 'partner' - 'outside' - 'now' v;
select t.as_user(x) from c where k = 2; create temp table h2 as select public.my_night() - 'number' - 'partner' - 'outside' - 'now' v;
select t.ok((select h1.v = h2.v and h1.v ->> 'state' = 'hold' from h1, h2), 'for two minutes the dead and the living read exactly the same');
select t.login('org@x');
select t.ok((select not exists (select 1 from jsonb_array_elements(public.game_board() -> 'couples') e where (e ->> 'ended')::boolean)), 'the board keeps quiet during the two minutes');
select t.skip('couples1');
select t.as_user(y) from c where k = 1; select t.ok((select public.my_night() ->> 'state' = 'dead'), 'two minutes later the partner hears');
select t.as_user(x) from c where k = 3; select t.ok((select public.my_night() ->> 'state' = 'dead'), 'no answer counts as a no');
select t.as_user(y) from c where k = 3; select t.ok((select public.my_night() ->> 'state' = 'no_answer'), 'and the silent one is told why');
select t.as_user(x) from c where k = 2; select t.ok((select public.my_night() @> '{"state":"date","round":2}'), 'the others go on to the last date');

-- Second hunt ends early: everyone says yes to everyone.
select t.skip('hunt'); select public.night_clock() ->> 'stage';
reset role;
select t.ok((select count(*) > 0 and count(*) = (select count(*) from private.taps where hunt = 1 and yes is null) from private.taps where hunt = 2 and yes is null), 'maybes are kept for the second hunt');
select t.ok((select count(*) from private.live_players(private.current_night()) p where p.level < 3 and
  (select count(*) from private.pairs r join private.live_players(private.current_night()) o on o.user_id = case when r.a = p.user_id then r.b else r.a end where r.fits and p.user_id in (r.a, r.b)) < 3) = 0,
  'second hunt: short lists are topped up again');
select count(*) still_hunting, private.early_bell(private.current_night()) bell_at from private.live_players(private.current_night());
select t.play(1, 4000);
select t.ok(t.stage('hunt') = 'over', 'the second hunt ends by itself at the cutoff');
select count(*) couples_after_hunt2 from private.couples where hunt = 2;
select t.ok((select count(*) = 25 from private.couples), 'exactly 25 couples of 125 guests: 40%, never more');

-- Crew
update public.door_staff set until = now() + interval '1 day';
set role authenticated;
select t.login('b@x');
select t.fails('select public.game_board()', 'crew_only', 'door staff without the gate stay out');
reset role; update public.door_staff set gate = true; set role authenticated;
select t.ok((select public.crew_guest(5) ->> 'number' = '5' and not public.crew_guest(5)::text ~ '"yes": (true|false)'), 'gatekeeper reads a page without the taps');
select t.fails($$select public.game_next('couples2', 'walk')$$, 'organisers_only', 'gatekeeper cannot ring the bell');

-- To the end: all remaining couples answer at random through the crew.
reset role;
create function t.finish() returns void language plpgsql security definer as $$
declare r record; n int := private.current_night();
begin
  for i in 1..20 loop
    for r in select p.number num from private.couples c join private.players p on p.user_id in (c.a, c.b) join private.clock k on k.track = 'couples' || c.hunt
      where not c.ended and k.stage like 'answer%' loop
      perform t.as_user(r.num); perform public.my_answer(random() < .8);
    end loop;
    update private.clock set ends_at = now() where ends_at is not null; perform private.tick(n);
  end loop;
end $$;
select t.finish();
select t.ok(t.stage('couples1') = 'done' and t.stage('couples2') = 'done' and t.stage('hunt') = 'over', 'the night reaches its end');
select counts from private.totals;
set role authenticated;
select t.as_user(2); select public.my_feedback(4, 'More blankets') is not null; select public.my_feedback(1, 'twice') is not null;
select t.login('org@x');
select t.ok((select jsonb_array_length(public.game_board() -> 'feedback') = 1), 'one feedback each, without a name');
select t.as_user(9);
update public.profiles set matching_consent_at = null, gender = null;
select t.ok((select public.my_night() ->> 'state' = 'left'), 'withdrawing consent takes you out of the game');
reset role;
update private.clock set started_at = now() - interval '31 days'; select private.erase_old_nights();
select t.ok(not exists (select 1 from private.players) and not exists (select 1 from private.taps) and not exists (select 1 from private.pairs) and not exists (select 1 from private.couples)
  and exists (select 1 from private.totals), 'after 30 days only the totals are left');
set role authenticated; select t.login('org@x');
select t.fails($$select public.game_reset('yes')$$, 'type_reset', 'reset needs the word');
select public.game_reset('RESET') is not null;
select t.ok((select bool_and(number is null and checked_in_at is null and paid) from public.door_guests()), 'reset checks everyone out and keeps the payments');
