-- Access rules: every check raises on failure, so a clean exit means all passed.
\set ON_ERROR_STOP on
create schema t; grant usage on schema t to anon, authenticated;
create function t.login(e text) returns void language plpgsql security definer as $$
begin perform set_config('request.jwt.claim.sub', coalesce((select id::text from auth.users where email = e), ''), false); end $$;
create function t.ok(c boolean, label text) returns void language plpgsql as $$
begin if c is distinct from true then raise exception 'FAIL: %', label; end if; raise notice 'ok   %', label; end $$;
create function t.fails(q text, want text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm like '%' || want || '%' then raise notice 'ok   %', label; return; end if;
    raise exception 'FAIL: % (got: %)', label, sqlerrm;
  end;
  raise exception 'FAIL: % (was allowed)', label;
end $$;
create function t.full_answers() returns jsonb language sql as $$
  select '{"recharging":"alone","pace":"mix","values":"honesty","conflict":"cool_off","fun":"explore","care":"time","future":"settled","home":"relaxed","kids":"open","smoking":"never","drugs":"never","nightlife":"often","intent":"long_term"}'::jsonb $$;
grant execute on all functions in schema t to anon, authenticated;
insert into auth.users (email) values ('a@x'), ('b@x'), ('org@x'), ('banned@x');
insert into public.organisers select id from auth.users where email = 'org@x';
insert into public.bans (email) values ('banned@x');

set role anon;
select t.login(null);
select t.fails('select * from public.profiles', 'permission denied', 'anon cannot read profiles');
select t.fails('select * from public.tickets', 'permission denied', 'anon cannot read tickets');
select t.fails('select public.complete_signup()', 'permission denied', 'anon cannot sign up');
select t.fails('select * from public.organiser_guests()', 'permission denied', 'anon cannot list guests');
select t.ok((select count(*) = 0 from storage.objects), 'anon sees no selfies');

set role authenticated;
select t.login('a@x');
select t.fails($$insert into public.profiles (user_id, answers) values (auth.uid(), t.full_answers())$$, 'consent_before_answers', 'no answers without consent');
select t.fails($$insert into storage.objects (bucket_id, name) values ('selfies', auth.uid() || '/selfie.jpg')$$, 'row-level security', 'no selfie before terms');
insert into public.profiles (user_id, terms_accepted_at, terms_version, matching_consent_at) values (auth.uid(), '2000-01-01', 'v1', '2000-01-01');
select t.ok((select terms_accepted_at > now() - interval '1 min' and matching_consent_at > now() - interval '1 min' from public.profiles), 'server sets consent times');
select t.fails('update public.profiles set age = 17', 'age_check', 'under 18 refused');
select t.fails('update public.profiles set age_min = 40, age_max = 30', 'age_range_order', 'age range order');
select t.fails('update public.profiles set age = 21, age_min = 18, age_max = 23', 'age_groups', 'under 22 cannot date over 22');
select t.fails('update public.profiles set age = 23, age_min = 21, age_max = 30', 'age_groups', 'over 22 cannot date under 22');
update public.profiles set age = 21, age_min = 18, age_max = 22;
update public.profiles set age = 23, age_min = 22, age_max = 30;
update public.profiles set age = 22, age_min = 18, age_max = 99;
update public.profiles set age = null, age_min = null, age_max = null;
select t.fails($$update public.profiles set answers = '{"kids":"maybe"}'$$, 'answers_check', 'unknown answer refused');
select t.fails($$update public.profiles set answers = '{"kids":null}'$$, 'answers_check', 'null answer refused');
update public.profiles set answers = t.full_answers();
update public.profiles set strikes = '{"nightlife":["rarely","often"]}';
select t.ok((select strikes -> 'nightlife' = '["rarely","often"]' from public.profiles), 'several dealbreakers, own answer included');
select t.fails($$update public.profiles set strikes = '{"smoking":["never","occasionally","regularly"]}'$$, 'strikes_ok', 'one option must stay open');
select t.fails($$update public.profiles set strikes = '{"kids":["no"]}'$$, 'strikes_ok', 'no dealbreakers on kids');
select t.fails($$update public.profiles set strikes = '{"values":["family"]}'$$, 'strikes_ok', 'dealbreakers only on smoking, drugs and nightlife');
select t.fails($$update public.profiles set strikes = '{"smoking":["never","never"]}'$$, 'strikes_ok', 'no repeats');
select t.fails($$update public.profiles set strikes = '{"smoking":["nonsense"]}'$$, 'strikes_ok', 'unknown dealbreaker refused');
select t.fails($$update public.profiles set strikes = '{"smoking":"never"}'$$, 'strikes_ok', 'dealbreakers must be a list');
select t.fails('select public.complete_signup()', 'profile_incomplete', 'incomplete profile refused');
select t.fails($$update public.profiles set gender = 'non_binary'$$, 'gender_check', 'old gender answers refused');
select t.fails($$update public.profiles set open_to = '{woman}'$$, 'open_to_check', 'old open-to answers refused');
select t.fails($$update public.profiles set gender_text = 'x'$$, 'no_gender_text', 'no free-text gender');
update public.profiles set first_name = 'A', age = 30, gender = 'nb_afab', open_to = '{cis_man,nb_afab}', age_min = 28, age_max = 40;
select t.fails('select public.complete_signup()', 'profile_incomplete', 'missing selfie refused');
insert into storage.objects (bucket_id, name) values ('selfies', auth.uid() || '/selfie.jpg');
select t.ok((select price_cents is null and status = 'reserved' from public.complete_signup()), 'no price before paying');
select t.ok((select tier = 'early' and price_cents = 2500 from public.my_price()), 'early price shown while places last');
select public.complete_signup();
select t.ok((select count(*) = 1 from public.tickets), 'second submit keeps one ticket');
select t.fails($$update public.tickets set status = 'paid'$$, 'permission denied', 'guest cannot mark paid');
select t.fails($$insert into public.organisers values (auth.uid())$$, 'permission denied', 'guest cannot become organiser');
select t.fails('select * from public.organiser_guests()', 'organisers_only', 'guest cannot list guests');
select t.fails('select public.delete_account()', 'selfie_still_stored', 'delete waits for the selfie');

select t.login('b@x');
select t.ok((select count(*) = 0 from public.profiles), 'guest cannot read another profile');
select t.ok((select count(*) = 0 from public.tickets), 'guest cannot read another ticket');
select t.ok((select count(*) = 0 from public.my_price()), 'no price without a place');
select t.ok((select count(*) = 0 from storage.objects), 'guest cannot read another selfie');
with u as (update public.profiles set first_name = 'hacked' returning 1) select t.ok((select count(*) = 0 from u), 'guest cannot change another profile');
select t.fails($$insert into public.profiles (user_id) select gen_random_uuid()$$, 'row-level security', 'cannot create a profile for someone else');
insert into public.profiles (user_id, terms_accepted_at, matching_consent_at) values (auth.uid(), now(), now());
select t.fails($$insert into storage.objects (bucket_id, name) values ('selfies', 'someone/selfie.jpg')$$, 'row-level security', 'cannot upload into another folder');
select t.fails($$update public.profiles set user_id = gen_random_uuid()$$, 'row-level security', 'cannot hand over a profile');

select t.login('org@x');
select t.ok((select count(*) = 2 from public.organiser_guests()), 'organiser lists guests');
select t.ok((select news_opt_in_at is null and not banned from public.organiser_guests() where email = 'a@x'), 'no news without a tick');
select t.ok((select count(*) = 1 from storage.objects), 'organiser can see selfies');
select t.ok((select count(*) = 0 from public.profiles), 'organiser cannot browse raw profiles');
select public.organiser_set_paid((select ticket_id from public.organiser_guests() where status = 'reserved'), true);
select t.ok((select count(*) = 1 from public.organiser_guests() where status = 'paid' and price_cents = 2500), 'organiser marks paid, early price');
select public.organiser_set_paid((select ticket_id from public.organiser_guests() where status = 'paid'), false);
select t.ok((select count(*) = 1 from public.organiser_guests() where status = 'reserved' and price_cents is null), 'undo clears the price');
select public.organiser_set_paid((select ticket_id from public.organiser_guests() where status = 'reserved'), true);

-- Check-in: a@x has paid, b@x works the door
reset role;
create function t.a_ticket() returns uuid language sql security definer as $$ select t.id from public.tickets t join auth.users u on u.id = t.user_id where u.email = 'a@x' $$;
set role authenticated;
select t.login('b@x');
select t.fails('select * from public.door_guests()', 'door_only', 'guest cannot open check-in');
select t.fails('select public.door_check_in(t.a_ticket(), true)', 'door_only', 'guest cannot check anyone in');
select t.fails('insert into public.door_staff values (auth.uid(), now())', 'permission denied', 'guest cannot become door staff');
reset role;
insert into public.door_staff select id, now() + interval '1 day' from auth.users where email = 'b@x';
set role authenticated;
select t.ok((select count(*) = 1 and bool_and(paid and email is null and not for_organiser) from public.door_guests()), 'door sees guests without emails');
select t.ok((select count(*) = 1 from storage.objects), 'door sees the selfie of a paid guest');
select t.fails('select * from public.organiser_guests()', 'organisers_only', 'door cannot open the full guest list');
select t.ok((select count(*) = 0 from public.profiles where user_id <> auth.uid()), 'door cannot read answers');
select public.door_check_in(t.a_ticket(), false);
select t.ok((select checked_in_at is not null and photo_ok = false from public.door_guests()), 'check-in stores a no to photos');
select public.door_check_in(t.a_ticket(), true);
select t.ok((select photo_ok from public.door_guests()), 'photo answer can change');
select public.door_check_in(t.a_ticket(), null);
select t.ok((select checked_in_at is null and photo_ok is null from public.door_guests()), 'check-in can be undone');
select public.door_check_in(t.a_ticket(), true);
select t.login('a@x');
update public.profiles set photo_ok = true, photo_asked_at = '2000-01-01';
select t.ok((select photo_asked_at > now() - interval '1 min' from public.profiles), 'server sets the photo answer time');
select t.login('b@x');
select t.ok((select photo_signup and photo_ok from public.door_guests()), 'door sees the sign-up photo answer');
select t.login('a@x');
update public.profiles set photo_ok = false;
select t.login('b@x');
select t.ok((select photo_ok = false and checked_in_at is not null from public.door_guests()), 'a later no reaches a guest who is already in');
select public.door_check_in(t.a_ticket(), null);
select t.login('org@x');
select t.ok((select email = 'a@x' and for_organiser from public.door_guests()), 'organiser sees emails at check-in');
select public.organiser_set_paid(t.a_ticket(), false);
select t.fails('select public.door_check_in(t.a_ticket(), true)', 'no_paid_ticket', 'unpaid guest cannot be checked in');
select t.login('b@x');
select t.ok((select count(*) = 0 from storage.objects), 'door cannot see selfies of unpaid guests');
select t.login('org@x');
select public.organiser_set_paid(t.a_ticket(), true);
reset role;
update public.door_staff set until = now() - interval '1 minute';
set role authenticated;
select t.login('b@x');
select t.fails('select * from public.door_guests()', 'door_only', 'door access ends on time');
select t.ok((select count(*) = 0 from storage.objects), 'selfies close when door access ends');
select t.login('org@x');

-- 40 early places by payment, then full price
reset role;
insert into auth.users (email) select 'g' || i || '@x' from generate_series(1, 41) i;
insert into public.profiles (user_id, first_name, age, gender, open_to, age_min, age_max, answers, terms_accepted_at, matching_consent_at)
  select id, 'G', 30, 'cis_man', '{cis_woman,trans_woman}', 25, 40, t.full_answers(), now(), now() from auth.users where email like 'g%' or email = 'banned@x';
insert into storage.objects (bucket_id, name) select 'selfies', id || '/selfie.jpg' from auth.users where email like 'g%' or email = 'banned@x';
do $$ begin for i in 1..41 loop perform t.login('g' || i || '@x'); perform public.complete_signup(); end loop; end $$;
select t.ok((select count(*) = 41 from public.tickets where status = 'reserved' and tier is null), 'signing up holds no price');
select t.login('org@x');
select public.organiser_set_paid(k.id, true) from (select t.id from public.tickets t join auth.users u on u.id = t.user_id
  where u.email like 'g%' and u.email <> 'g1@x') k;
select t.ok((select count(*) filter (where tier = 'early' and price_cents = 2500) = 40 and count(*) filter (where tier = 'full' and price_cents = 3000) = 1 from public.tickets), 'exactly 40 early by payment, rest full price');
select public.organiser_set_paid((select id from public.tickets where tier = 'early' and user_id is not null limit 1), true);
select t.ok((select count(*) = 40 from public.tickets where tier = 'early'), 'marking paid twice changes nothing');
select t.login('g1@x');
select t.ok((select tier = 'full' and price_cents = 3000 from public.my_price()), 'full price shown once early places are gone');

set role authenticated;
select t.login('banned@x');
select t.fails('select public.complete_signup()', 'not_allowed', 'banned email refused');

select t.login('org@x');
select t.ok((select banned from public.organiser_guests() where email = 'banned@x'), 'banned email is marked for the mailing lists');

select t.login('g1@x');
update public.profiles set matching_consent_at = null;
select t.ok((select answers = '{}' and open_to = '{}' and (select count(*) = 0 from public.tickets) from public.profiles), 'withdrawing consent wipes answers and reservation');

select t.login('a@x');
delete from storage.objects;
select public.delete_account();
reset role;
select t.ok(not exists (select 1 from auth.users where email = 'a@x') and (select count(*) = 1 from public.tickets where user_id is null and status = 'paid'), 'delete removes the person, keeps the anonymous payment record');
select t.ok((select count(*) = 42 from storage.objects), 'delete touched only own selfie');
