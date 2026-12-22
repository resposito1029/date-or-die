-- Dealbreakers only on smoking, drugs and nightlife. Earlier picks on other questions are cleared.
create or replace function private.strikes_valid(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(s) = 'object' and not exists (
    select 1 from jsonb_each(s) e
    where case
      when e.key not in ('smoking', 'drugs', 'nightlife') then true
      when jsonb_typeof(e.value) <> 'array' then true
      else not (private.answer_options() -> e.key) @> e.value
        or jsonb_array_length(e.value) >= jsonb_array_length(private.answer_options() -> e.key)
        or jsonb_array_length(e.value) <> (select count(distinct x) from jsonb_array_elements(e.value) x)
    end
  )
$$;

update public.profiles
   set strikes = strikes - array(select jsonb_object_keys(strikes) except select unnest(array['smoking', 'drugs', 'nightlife']))
 where not private.strikes_valid(strikes);
