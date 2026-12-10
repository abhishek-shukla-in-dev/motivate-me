-- Show all wall notes in Admin Wall moderation, not only reported or hidden ones.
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
     order by n.report_count desc, n.created_at desc
     limit 100;
end;
$$;
