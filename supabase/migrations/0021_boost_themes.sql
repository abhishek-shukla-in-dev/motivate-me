-- Boost themes: a person can pick up to three themes (the tags on the boost library) so
-- their daily boost leans toward what helps them. An empty list means no preference.
--
-- The tags are free text, because the owner can add boosts with new tags, so the database
-- only bounds the size: at most three themes and a short total length.
alter table public.profiles
  add column boost_themes text[] not null default '{}';

alter table public.profiles
  add constraint profiles_boost_themes_size check (
    cardinality(boost_themes) <= 3
    and char_length(array_to_string(boost_themes, ',')) <= 100
  );

-- Column-level grants (see 0016): people may write only the columns the app uses.
grant update (boost_themes) on public.profiles to authenticated;
