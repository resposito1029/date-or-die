-- Dealbreakers: several per question, own answer allowed, at least one option always left.
-- strikes is now {"pace": ["planned", "mix"]}, in the order they were picked.
alter table public.profiles drop constraint strikes_ok;
drop function private.strikes_valid(jsonb, jsonb);

create function private.strikes_valid(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(s) = 'object' and not exists (
    select 1 from jsonb_each(s) e
    where case
      when e.key in ('kids', 'intent') then true
      when private.answer_options() -> e.key is null then true
      when jsonb_typeof(e.value) <> 'array' then true
      else not (private.answer_options() -> e.key) @> e.value
        or jsonb_array_length(e.value) >= jsonb_array_length(private.answer_options() -> e.key)
        or jsonb_array_length(e.value) <> (select count(distinct x) from jsonb_array_elements(e.value) x)
    end
  )
$$;
revoke execute on function private.strikes_valid(jsonb) from public, anon;
grant execute on function private.strikes_valid(jsonb) to authenticated;

update public.profiles
   set strikes = (select jsonb_object_agg(key, jsonb_build_array(value)) from jsonb_each(strikes))
 where strikes <> '{}';

alter table public.profiles add constraint strikes_ok check (private.strikes_valid(strikes));
