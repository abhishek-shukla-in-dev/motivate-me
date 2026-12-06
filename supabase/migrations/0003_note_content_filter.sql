-- Motivate Me: enforce the wall's word filter in the database.
-- The browser checks first for a fast error. This trigger is the real guard,
-- so direct API calls can't bypass it.
--
-- Keep the word list in sync with BANNED_WORDS in src/domain/moderation.ts.

create or replace function public.enforce_note_content()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body ~* '\y(idiot|stupid|moron|loser|dumb|ugly|hate|kill|die)\y' then
    raise exception 'Please keep it kind. Try different wording.' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

create trigger cheer_notes_content_filter
  before insert on public.cheer_notes
  for each row execute function public.enforce_note_content();
