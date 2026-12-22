-- Under 22s and over 22s are never matched; 22-year-olds can go either way.
alter table public.profiles add constraint age_groups
  check ((age >= 22 or age_max <= 22) and (age <= 22 or age_min >= 22));
