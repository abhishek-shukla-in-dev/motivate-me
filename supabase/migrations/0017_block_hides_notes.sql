-- Motivate Me: blocking hides a person's wall notes, and unblocking shows them again.
--
-- Until now a block hid notes and unblocking did not. The block also cannot tell
-- its own hides apart from moderator hides, so unblocking would have to guess.
-- hidden_by_block records which notes the block hid.
--
-- Rules:
--   - Block (owner_hide_account_notes) hides visible notes and sets the flag.
--   - Unblock (owner_restore_account_notes) shows only flagged notes and clears the flag.
--   - A moderator's show or hide decision clears the flag, so unblocking never
--     undoes a moderator's choice.
--   - Reports stay as they are. Showing a note again through the moderation
--     page still clears its reports, as before.

alter table public.cheer_notes
  add column hidden_by_block boolean not null default false;

create or replace function public.owner_hide_account_notes(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_owner();

  update public.cheer_notes
     set status = 'hidden',
         hidden_by_block = true
   where user_id = p_user_id and status = 'visible';
  get diagnostics v_count = row_count;

  return v_count;
end;
$$;

create or replace function public.owner_restore_account_notes(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_owner();

  update public.cheer_notes
     set status = 'visible',
         hidden_by_block = false
   where user_id = p_user_id and hidden_by_block;
  get diagnostics v_count = row_count;

  return v_count;
end;
$$;

revoke execute on function public.owner_restore_account_notes(uuid) from public, anon;
grant execute on function public.owner_restore_account_notes(uuid) to authenticated;

-- A moderator's decision replaces the block's: the flag is cleared either way.
-- Otherwise unblocking could show a note the moderator chose to hide.
create or replace function public.owner_set_note_status(p_note_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  if p_status not in ('visible', 'hidden') then
    raise exception 'Status must be visible or hidden' using errcode = '22023';
  end if;

  -- Showing a note again clears its reports, so it is judged fresh.
  if p_status = 'visible' then
    delete from public.cheer_note_reports where note_id = p_note_id;
  end if;

  update public.cheer_notes
     set status = p_status,
         report_count = case when p_status = 'visible' then 0 else report_count end,
         hidden_by_block = false
   where id = p_note_id;

  if not found then
    raise exception 'That note no longer exists.' using errcode = 'P0002';
  end if;

  perform public.log_admin_action(
    case when p_status = 'visible' then 'note_show' else 'note_hide' end,
    p_note_id::text,
    '{}'::jsonb
  );
end;
$$;
