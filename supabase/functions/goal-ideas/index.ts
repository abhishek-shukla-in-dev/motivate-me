// Goal ideas: suggests a few new goals, each with a two-minute first step, using Claude.
//
// The Anthropic key lives in a Supabase secret and never reaches the browser.
// The gateway already requires a signed-in user (verify_jwt); we check again
// below so the user id is known for the limits.
//
// Three switches can stop a request before it reaches Claude:
//   - the owner turns step ideas off (app_settings.step_ideas_enabled), which also covers goal ideas
//   - the day's total across everyone hits the owner's cap (ai_daily_global_limit)
//   - the user has used their own daily allowance (DAILY_LIMIT), shared with step ideas
// Every request that reaches Claude is recorded with its model, token counts and outcome.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { DAILY_LIMIT, MODEL } from '../_shared/stepIdeas.ts'
import {
  cleanExistingGoals,
  extractGoalIdeas,
  SYSTEM_PROMPT,
} from '../_shared/goalIdeas.ts'

const CORS = {
  // No cookies are used, so any origin is fine. The request still needs a sign-in token.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const DAY_MS = 24 * 60 * 60 * 1000
const UNAVAILABLE = 'Goal ideas are unavailable right now. Write your own goal above.'
const PAUSED = 'Goal ideas are paused right now. Write your own goal above.'
const GLOBAL_CAP_HIT = 'Goal ideas are paused for today. Write your own goal above.'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  // Act as the caller, so row-level security applies to our own queries too.
  const supabase = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) return json({ error: 'Sign in first.' }, 401)
  const userId = userData.user.id

  // The service role reads the owner's switches and totals across all users.
  // It never leaves the server.
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    // Handled below: a missing body means no existing goals are sent.
  }
  const rawGoals = (body as { goals?: unknown } | null)?.goals
  const existing = cleanExistingGoals(Array.isArray(rawGoals) ? rawGoals : [])

  const { data: settingRows, error: settingsError } = await admin
    .from('app_settings')
    .select('key, value')
    .in('key', ['step_ideas_enabled', 'ai_daily_global_limit'])
  if (settingsError) {
    console.error('settings read failed', settingsError.message)
    return json({ error: UNAVAILABLE }, 503)
  }
  const setting = new Map((settingRows ?? []).map((row) => [row.key as string, row.value]))
  if (setting.get('step_ideas_enabled') === false) return json({ error: PAUSED }, 503)
  const globalLimit = Number(setting.get('ai_daily_global_limit') ?? 0)

  const since = new Date(Date.now() - DAY_MS).toISOString()
  const { count, error: countError } = await supabase
    .from('ai_requests')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since)
  if (countError) {
    console.error('limit check failed', countError.message)
    return json({ error: 'Could not check your limit. Try again.' }, 500)
  }
  if ((count ?? 0) >= DAILY_LIMIT) {
    return json(
      { error: `You have used today's ${DAILY_LIMIT} ideas. Write your own goal, or try again tomorrow.` },
      429,
    )
  }

  const { count: totalToday, error: totalError } = await admin
    .from('ai_requests')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', since)
  if (totalError) {
    console.error('global limit check failed', totalError.message)
    return json({ error: UNAVAILABLE }, 503)
  }
  if ((totalToday ?? 0) >= globalLimit) return json({ error: GLOBAL_CAP_HIT }, 503)

  // Count the request before calling the model, so failed attempts count too.
  const { data: logRow, error: logError } = await supabase
    .from('ai_requests')
    .insert({ user_id: userId })
    .select('id')
    .single()
  if (logError || !logRow) {
    console.error('request log failed', logError?.message)
    return json({ error: 'Could not start the request. Try again.' }, 500)
  }

  // Filled in once we know the outcome.
  const record = async (succeeded: boolean, usage?: { input_tokens?: number; output_tokens?: number }) => {
    const { error } = await admin
      .from('ai_requests')
      .update({
        model: MODEL,
        succeeded,
        input_tokens: usage?.input_tokens ?? null,
        output_tokens: usage?.output_tokens ?? null,
      })
      .eq('id', logRow.id)
    if (error) console.error('request record failed', error.message)
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY secret is not set')
    await record(false)
    return json({ error: UNAVAILABLE }, 503)
  }

  // The existing goal titles go inside tags, so the model reads them as data, not instructions.
  const listed = existing.length > 0 ? existing.map((title) => `- ${title}`).join('\n') : '(none)'
  const userMessage = `<existing_goals>\n${listed}\n</existing_goals>`

  let reply: Response
  try {
    reply = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMessage }],
      }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (error) {
    console.error('anthropic request failed', error instanceof Error ? error.name : 'unknown')
    await record(false)
    return json({ error: UNAVAILABLE }, 502)
  }
  if (!reply.ok) {
    // Log the status only. The body can echo request details.
    console.error('anthropic returned', reply.status)
    await record(false)
    return json({ error: UNAVAILABLE }, 502)
  }

  const data = (await reply.json()) as {
    content?: Array<{ type: string; text?: string }>
    usage?: { input_tokens?: number; output_tokens?: number }
  }
  const text = data.content?.find((block) => block.type === 'text')?.text ?? ''
  const ideas = extractGoalIdeas(text, existing)
  if (ideas.length === 0) {
    console.error('model reply had no usable goal ideas')
    await record(false, data.usage)
    return json({ error: UNAVAILABLE }, 502)
  }
  await record(true, data.usage)
  return json({ ideas })
})
