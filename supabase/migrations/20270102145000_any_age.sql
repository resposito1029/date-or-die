-- Guests pick any age range from 18 (Bobby, 2 Jan 2027). Replaces the under-22 rule.
alter table public.profiles drop constraint age_groups;
