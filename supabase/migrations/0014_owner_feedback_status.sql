-- Motivate Me: the owner tracks each piece of feedback as new, reviewed or done.
--
-- Users still cannot read feedback back. The owner's list gains the item id and
-- status, so the owner page can update one item at a time.

alter table public.feedback
  add column status text not null default 'new'
    check (status in ('new', 'reviewed', 'done'));

-- The return type changes, so the old function is dropped first.
drop function if exists public.owner_feedback();

create or replace function public.owner_feedback()
returns table (
  feedback_id bigint,
  created_at timestamptz,
  display_name text,
  page text,
  body text,
  feedback_status text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  return query
    select f.id, f.created_at, p.display_name, f.page, f.body, f.status
      from public.feedback f
      join public.profiles p on p.id = f.user_id
     order by f.created_at desc
     limit 100;
end;
$$;

create or replace function public.owner_set_feedback_status(p_id bigint, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  if p_status not in ('new', 'reviewed', 'done') then
    raise exception 'Status must be new, reviewed or done.' using errcode = '22023';
  end if;

  update public.feedback set status = p_status where id = p_id;
  if not found then
    raise exception 'That feedback no longer exists.' using errcode = 'P0002';
  end if;

  perform public.log_admin_action('feedback_status', p_id::text, jsonb_build_object('status', p_status));
end;
$$;

revoke execute on function public.owner_feedback() from public, anon;
revoke execute on function public.owner_set_feedback_status(bigint, text) from public, anon;
grant execute on function public.owner_feedback() to authenticated;
grant execute on function public.owner_set_feedback_status(bigint, text) to authenticated;
