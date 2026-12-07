-- Wall reactions: a person can react to a note with a heart, "strong" or "thanks".
--
-- Reactions are anonymous. Other people see only a count per kind (through the wall view,
-- which still has no author and no person id). A person can read their own reactions, so the
-- app can show which ones they picked, and nothing else. People cannot write the table
-- directly: toggle_note_reaction is the only way in, so it can refuse hidden notes and cap
-- how many a person adds a day.

create table public.note_reactions (
  note_id uuid not null references public.cheer_notes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('heart', 'strong', 'thanks')),
  created_at timestamptz not null default now(),
  primary key (note_id, user_id, kind)
);
create index note_reactions_user_day_idx on public.note_reactions (user_id, created_at);

alter table public.note_reactions enable row level security;

create policy note_reactions_select_own on public.note_reactions
  for select using (user_id = auth.uid());

-- Reading is all a signed-in person may do directly. Writes go through the function below.
revoke insert, update, delete, truncate, references, trigger on public.note_reactions from authenticated;
grant select on public.note_reactions to authenticated;

-- Turns the signed-in person's reaction on if it was off, and off if it was on.
-- Returns true when the reaction is now on. At most 60 new reactions a day (UTC), so one
-- person cannot flood the counts. Taking one back is always allowed.
create or replace function public.toggle_note_reaction(p_note_id uuid, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed integer;
  v_today integer;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if p_kind is null or p_kind not in ('heart', 'strong', 'thanks') then
    raise exception 'That reaction is not available.' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.cheer_notes where id = p_note_id and status = 'visible'
  ) then
    raise exception 'That note is not available.' using errcode = 'P0002';
  end if;

  delete from public.note_reactions
   where note_id = p_note_id and user_id = auth.uid() and kind = p_kind;
  get diagnostics v_removed = row_count;
  if v_removed > 0 then
    return false;
  end if;

  select count(*) into v_today
    from public.note_reactions
   where user_id = auth.uid()
     and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if v_today >= 60 then
    raise exception 'You have reacted a lot today. Come back tomorrow.';
  end if;

  insert into public.note_reactions (note_id, user_id, kind)
  values (p_note_id, auth.uid(), p_kind);
  return true;
end;
$$;

revoke execute on function public.toggle_note_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_note_reaction(uuid, text) to authenticated;

-- The wall view gains one count per kind, still with no author and no person id.
create or replace view public.public_cheer_notes as
select
  n.id,
  n.body,
  n.created_at,
  n.report_count,
  (select count(*) from public.note_reactions r where r.note_id = n.id and r.kind = 'heart')::integer as heart_count,
  (select count(*) from public.note_reactions r where r.note_id = n.id and r.kind = 'strong')::integer as strong_count,
  (select count(*) from public.note_reactions r where r.note_id = n.id and r.kind = 'thanks')::integer as thanks_count
from public.cheer_notes n
where n.status = 'visible';

grant select on public.public_cheer_notes to authenticated;
