-- Motivate Me: wall moderation for the app owner.
--
-- The owner sees reported or hidden notes (text, author display name, counts).
-- The owner can hide, show again (which clears the reports), or delete a note.
-- Every action is written to admin_actions without the note text.
-- Also: new wall posts are refused while the owner has paused the wall.

create or replace function public.owner_reported_notes()
returns table (
  note_id uuid,
  body text,
  author_name text,
  created_at timestamptz,
  report_count integer,
  note_status text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  return query
    select n.id, n.body, p.display_name, n.created_at, n.report_count, n.status
      from public.cheer_notes n
      join public.profiles p on p.id = n.user_id
     where n.report_count > 0 or n.status = 'hidden'
     order by n.report_count desc, n.created_at desc
     limit 100;
end;
$$;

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
         report_count = case when p_status = 'visible' then 0 else report_count end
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

create or replace function public.owner_delete_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();

  delete from public.cheer_notes where id = p_note_id;
  if not found then
    raise exception 'That note no longer exists.' using errcode = 'P0002';
  end if;

  perform public.log_admin_action('note_delete', p_note_id::text, '{}'::jsonb);
end;
$$;

-- Owner switch: the wall accepts new posts only while wall_enabled is true.
drop policy if exists cheer_notes_insert_own on public.cheer_notes;
create policy cheer_notes_insert_own on public.cheer_notes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.app_settings s
       where s.key = 'wall_enabled' and s.value = 'true'::jsonb
    )
  );

revoke execute on function public.owner_reported_notes() from public, anon;
revoke execute on function public.owner_set_note_status(uuid, text) from public, anon;
revoke execute on function public.owner_delete_note(uuid) from public, anon;
grant execute on function public.owner_reported_notes() to authenticated;
grant execute on function public.owner_set_note_status(uuid, text) to authenticated;
grant execute on function public.owner_delete_note(uuid) to authenticated;
