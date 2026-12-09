-- Motivate Me: aggregate-only owner insights.
--
-- Returns weekly active users, challenge completion rates, 30-day wall/reaction
-- totals, and 30-day AI request/cost trends. Counts only: never emails, goal
-- titles, step text, or note bodies. Gated on assert_owner().

create or replace function public.owner_insights()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_this_monday date := date_trunc('week', current_date)::date;
  v_weekly jsonb;
  v_challenges jsonb;
  v_wall jsonb;
  v_ai jsonb;
begin
  perform public.assert_owner();

  select coalesce(jsonb_agg(row_data order by week_start), '[]'::jsonb)
    into v_weekly
    from (
      select
        w.week_start,
        jsonb_build_object(
          'weekStart', to_char(w.week_start, 'YYYY-MM-DD'),
          'activeUsers', coalesce(count(distinct s.user_id), 0),
          'stepsCompleted', coalesce(count(s.id), 0)
        ) as row_data
      from (
        select (v_this_monday - (g * 7))::date as week_start
        from generate_series(0, 7) as g
      ) w
      left join public.tiny_steps s
        on s.completed_at is not null
       and s.scheduled_for >= w.week_start
       and s.scheduled_for < w.week_start + 7
      group by w.week_start
    ) t;

  select coalesce(jsonb_agg(row_data order by title), '[]'::jsonb)
    into v_challenges
    from (
      select
        c.title,
        jsonb_build_object(
          'id', c.id,
          'title', c.title,
          'totalRuns', count(e.id),
          'activeRuns', count(e.id) filter (where e.status = 'active'),
          'completedRuns', count(e.id) filter (where e.status = 'completed')
        ) as row_data
      from public.challenges c
      left join public.challenge_enrollments e on e.challenge_id = c.id
      group by c.id, c.title
    ) t;

  select jsonb_build_object(
    'notesPosted', (
      select count(*) from public.cheer_notes where created_at >= now() - interval '30 days'
    ),
    'reactions', jsonb_build_object(
      'heart', (select count(*) from public.note_reactions where kind = 'heart' and created_at >= now() - interval '30 days'),
      'strong', (select count(*) from public.note_reactions where kind = 'strong' and created_at >= now() - interval '30 days'),
      'thanks', (select count(*) from public.note_reactions where kind = 'thanks' and created_at >= now() - interval '30 days')
    )
  ) into v_wall;

  select coalesce(jsonb_agg(row_data order by week_start), '[]'::jsonb)
    into v_ai
    from (
      select
        w.week_start,
        jsonb_build_object(
          'weekStart', to_char(w.week_start, 'YYYY-MM-DD'),
          'requests', count(r.id),
          'errors', count(r.id) filter (where r.succeeded = false),
          'estimatedUsd', round(
            (coalesce(sum(r.input_tokens), 0) * 0.10 + coalesce(sum(r.output_tokens), 0) * 0.50) / 1000000.0,
            4
          )
        ) as row_data
      from (
        select (v_this_monday - (g * 7))::date as week_start
        from generate_series(0, 3) as g
      ) w
      left join public.ai_requests r
        on r.created_at >= w.week_start::timestamptz
       and r.created_at < (w.week_start + 7)::timestamptz
      group by w.week_start
    ) t;

  return jsonb_build_object(
    'weeklyActive', v_weekly,
    'challenges', v_challenges,
    'wallLast30d', v_wall,
    'aiLast30d', v_ai
  );
end;
$$;

revoke all on function public.owner_insights() from public, anon;
grant execute on function public.owner_insights() to authenticated;
