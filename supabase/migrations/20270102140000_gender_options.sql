-- Gender options: cis and trans, and non-binary by sex assigned at birth, so "open to dating" can tell them apart.
-- Nobody's old answer says which one they are, so old answers are cleared and the site asks again.
alter table public.profiles drop constraint profiles_gender_check;
update public.profiles set gender = null, gender_text = null, open_to = '{}';
alter table public.profiles add constraint profiles_gender_check
  check (gender in ('cis_woman','trans_woman','cis_man','trans_man','nb_afab','nb_amab'));
-- "In your own words" is gone: it can't be matched. The column stays, empty.
alter table public.profiles add constraint no_gender_text check (gender_text is null);

create or replace function private.genders_valid(g text[]) returns boolean
language sql immutable set search_path = '' as $$
  select g <@ array['cis_woman','trans_woman','cis_man','trans_man','nb_afab','nb_amab']
     and cardinality(g) = (select count(distinct x) from unnest(g) x)
$$;
