-- Motivate Me: AI controls for the app owner.
--
-- Each step-ideas request now records its model, token counts and outcome.
-- The Edge Function writes these with the service role; users cannot change them.
-- owner_ai_usage() totals the last 24 hours and estimates the cost.

alter table public.ai_requests
  add column model text,
  add column input_tokens integer check (input_tokens is null or input_tokens >= 0),
  add column output_tokens integer check (output_tokens is null or output_tokens >= 0),
  add column succeeded boolean;

create or replace function public.owner_ai_usage()
returns table (
  requests_last_day bigint,
  total_input_tokens bigint,
  total_output_tokens bigint,
  estimated_usd numeric,
  global_daily_limit integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requests bigint;
  v_input bigint;
  v_output bigint;
  v_limit integer;
begin
  perform public.assert_owner();

  select count(*),
         coalesce(sum(r.input_tokens), 0),
         coalesce(sum(r.output_tokens), 0)
    into v_requests, v_input, v_output
    from public.ai_requests r
   where r.created_at >= now() - interval '1 day';

  select (s.value #>> '{}')::integer into v_limit
    from public.app_settings s
   where s.key = 'ai_daily_global_limit';

  -- Estimate at the model's list price: $0.10 per million input tokens, $0.50 per million output tokens.
  return query select
    v_requests,
    v_input,
    v_output,
    round((v_input * 0.10 + v_output * 0.50) / 1000000.0, 4),
    v_limit;
end;
$$;

revoke execute on function public.owner_ai_usage() from public, anon;
grant execute on function public.owner_ai_usage() to authenticated;
