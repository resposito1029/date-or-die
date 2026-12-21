-- Date or Die, Phase 1: profiles, answers, private selfies, ticket reservations.
-- Guests reach only their own rows. Organisers go through the organiser_* functions.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Allowed answers. Keys must match js/questions.js; the wording lives only there.
create function private.answer_options() returns jsonb
language sql immutable set search_path = '' as $$
  select '{
    "recharging": ["alone","one_or_two","group","depends"],
    "pace": ["spontaneous","planned","mix"],
    "values": ["honesty","independence","ambition","family","adventure"],
    "conflict": ["right_then","cool_off","big_ones_only","write_first"],
    "fun": ["go_out","make_things","stay_in","explore"],
    "care": ["words","time","touch","helping","gifts"],
    "future": ["settled","career","moving","not_sure"],
    "home": ["daily_tidy","weekly_tidy","own_way","relaxed"],
    "kids": ["yes","open","no","have_no_more","have_open"],
    "smoking": ["never","occasionally","regularly"],
    "drugs": ["never","occasionally","regularly"],
    "nightlife": ["rarely","now_and_then","often","most_weekends"],
    "intent": ["long_term","open_long_term","see_where","monogamy_for_now"]
  }'::jsonb
$$;

create function private.answers_valid(a jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(a) = 'object' and not exists (
    select 1 from jsonb_each(a) e
    where jsonb_typeof(e.value) <> 'string'
       or not coalesce((private.answer_options() -> e.key) ? (e.value #>> '{}'), false)
  )
$$;

-- One strike per question, never on your own answer, never on the two hard blocks.
create function private.strikes_valid(s jsonb, a jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select private.answers_valid(s) and not exists (
    select 1 from jsonb_each_text(s) e
    where e.key in ('kids', 'intent')
       or a ->> e.key is null
       or a ->> e.key = e.value
  )
$$;

create function private.genders_valid(g text[]) returns boolean
language sql immutable set search_path = '' as $$
  select g <@ array['woman','man','non_binary','self_describe']
     and cardinality(g) = (select count(distinct x) from unnest(g) x)
$$;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_name text check (char_length(btrim(first_name)) between 1 and 60),
  age smallint check (age between 18 and 99),
  gender text check (gender in ('woman','man','non_binary','self_describe')),
  gender_text text check (char_length(gender_text) <= 60),
  open_to text[] not null default '{}' check (private.genders_valid(open_to)),
  age_min smallint check (age_min between 18 and 99),
  age_max smallint check (age_max between 18 and 99),
  answers jsonb not null default '{}' check (private.answers_valid(answers)),
  strikes jsonb not null default '{}',
  terms_accepted_at timestamptz,
  terms_version text check (char_length(terms_version) <= 40),
  matching_consent_at timestamptz,
  news_opt_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint age_range_order check (age_min <= age_max),
  constraint strikes_ok check (private.strikes_valid(strikes, answers)),
  constraint consent_before_answers check (
    matching_consent_at is not null
    or (open_to = '{}' and answers = '{}' and strikes = '{}')
  )
);

create table public.nights (
  id int primary key generated always as identity,
  name text not null,
  early_places int not null default 40,
  early_cents int not null default 2500,
  full_cents int not null default 3000,
  is_open boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index one_open_night on public.nights (is_open) where is_open;

-- user_id goes null when a paid guest deletes their account: the payment record stays, the person does not.
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  night_id int not null references public.nights (id),
  user_id uuid references auth.users (id) on delete set null,
  tier text not null check (tier in ('early','full')),
  price_cents int not null,
  status text not null default 'reserved' check (status in ('reserved','paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (night_id, user_id)
);
create index tickets_user on public.tickets (user_id);

create table public.organisers (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.bans (
  email text primary key check (email = lower(email)),
  name text,
  created_at timestamptz not null default now()
);

create function private.is_organiser() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organisers where user_id = (select auth.uid()))
$$;

-- Server sets consent times; withdrawing consent wipes the answers and any unpaid reservation.
create function private.profile_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.terms_accepted_at := case when new.terms_accepted_at is not null then now() end;
    new.matching_consent_at := case when new.matching_consent_at is not null then now() end;
    new.news_opt_in_at := case when new.news_opt_in_at is not null then now() end;
    return new;
  end if;
  new.created_at := old.created_at;
  new.terms_accepted_at := case when new.terms_accepted_at is not null then
    case when new.terms_version is distinct from old.terms_version then now()
         else coalesce(old.terms_accepted_at, now()) end end;
  new.matching_consent_at := case when new.matching_consent_at is not null then coalesce(old.matching_consent_at, now()) end;
  new.news_opt_in_at := case when new.news_opt_in_at is not null then coalesce(old.news_opt_in_at, now()) end;
  if new.matching_consent_at is null and old.matching_consent_at is not null then
    new.open_to := '{}';
    new.answers := '{}';
    new.strikes := '{}';
    delete from public.tickets where user_id = old.user_id and status = 'reserved';
  end if;
  return new;
end $$;
create trigger profile_before_write before insert or update on public.profiles
  for each row execute function private.profile_before_write();

alter table public.profiles enable row level security;
alter table public.nights enable row level security;
alter table public.tickets enable row level security;
alter table public.organisers enable row level security;
alter table public.bans enable row level security;

revoke all on public.profiles, public.nights, public.tickets, public.organisers, public.bans from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.tickets to authenticated;

create policy "own profile: read" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own profile: create" on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own profile: change" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own ticket: read" on public.tickets for select to authenticated
  using (user_id = (select auth.uid()));

-- Finish sign-up: checks everything is there, then holds a place at the right price.
create function public.complete_signup() returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.profiles;
  n public.nights;
  t public.tickets;
  is_early boolean;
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

  -- The row lock makes simultaneous sign-ups queue, so exactly early_places get the early price.
  select * into n from public.nights where is_open for update;
  if n.id is null then raise exception 'signups_closed'; end if;

  select * into t from public.tickets where night_id = n.id and user_id = uid;
  if t.id is not null then return t; end if;

  select count(*) < n.early_places into is_early
    from public.tickets where night_id = n.id and tier = 'early';
  insert into public.tickets (night_id, user_id, tier, price_cents)
  values (n.id, uid,
          case when is_early then 'early' else 'full' end,
          case when is_early then n.early_cents else n.full_cents end)
  returning * into t;
  return t;
end $$;

-- The page removes the selfie through the storage API first; this refuses until it is gone,
-- so a photo can never outlive its account.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'selfies' and name like uid::text || '/%')
  then raise exception 'selfie_still_stored'; end if;
  delete from public.tickets where user_id = uid and status = 'reserved';
  delete from auth.users where id = uid;
end $$;

create function public.organiser_guests()
returns table (user_id uuid, email text, first_name text, age smallint, gender text, gender_text text,
               open_to text[], age_min smallint, age_max smallint, joined_at timestamptz,
               ticket_id uuid, tier text, price_cents int, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  return query
    select p.user_id, u.email::text, p.first_name, p.age, p.gender, p.gender_text,
           p.open_to, p.age_min, p.age_max, p.created_at, t.id, t.tier, t.price_cents, t.status
    from public.profiles p
    join auth.users u on u.id = p.user_id
    left join public.tickets t on t.user_id = p.user_id
      and t.night_id = (select n.id from public.nights n order by n.is_open desc, n.id desc limit 1)
    order by p.created_at desc;
end $$;

create function public.organiser_set_paid(ticket uuid, paid boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_organiser() then raise exception 'organisers_only'; end if;
  update public.tickets
     set status = case when paid then 'paid' else 'reserved' end,
         paid_at = case when paid then now() end
   where id = ticket;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.complete_signup(), public.delete_account(),
  public.organiser_guests(), public.organiser_set_paid(uuid, boolean) to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.answer_options(), private.answers_valid(jsonb),
  private.strikes_valid(jsonb, jsonb), private.genders_valid(text[]), private.is_organiser() to authenticated;

-- Selfies: private bucket, one JPEG per guest at <user id>/selfie.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('selfies', 'selfies', false, 2097152, array['image/jpeg']);

create policy "selfie: read own or organiser" on storage.objects for select to authenticated
  using (bucket_id = 'selfies'
         and (name = (select auth.uid())::text || '/selfie.jpg' or (select private.is_organiser())));
create policy "selfie: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies' and name = (select auth.uid())::text || '/selfie.jpg'
              and exists (select 1 from public.profiles where user_id = (select auth.uid())
                          and terms_accepted_at is not null));
create policy "selfie: replace own" on storage.objects for update to authenticated
  using (bucket_id = 'selfies' and name = (select auth.uid())::text || '/selfie.jpg')
  with check (bucket_id = 'selfies' and name = (select auth.uid())::text || '/selfie.jpg');
create policy "selfie: remove own" on storage.objects for delete to authenticated
  using (bucket_id = 'selfies' and name = (select auth.uid())::text || '/selfie.jpg');

insert into public.nights (name, is_open) values ('Night 1', true);
