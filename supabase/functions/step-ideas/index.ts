// Step ideas: turns a goal into a few tiny first steps with Claude.
//
// The Anthropic key lives in a Supabase secret and never reaches the browser.
// The gateway already requires a signed-in user (verify_jwt); we check again
// below so the user id is known for the daily limit.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  cleanGoal,
  DAILY_LIMIT,
  extractIdeas,
  MODEL,
  SYSTEM_PROMPT,
} from '../_shared/stepIdeas.ts'

const CORS = {
  // No cookies are used, so any origin is fine. The request still needs a sign-in token.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const DAY_MS = 24 * 60 * 60 * 1000
const UNAVAILABLE = 'Step ideas are unavailable right now. Write your own step below.'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  // Act as the caller, so row-level security applies to our own queries too.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) return json({ error: 'Sign in first.' }, 401)
  const userId = userData.user.id

  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    // Handled below: a missing body is treated as no goal.
  }
  const goal = cleanGoal((body as { goal?: unknown } | null)?.goal)
  if (!goal) return json({ error: 'Write the goal first.' }, 400)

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
      { error: `You have used today's ${DAILY_LIMIT} step ideas. Write your own step, or try again tomorrow.` },
      429,
    )
  }

  // Count the request before calling the model, so failed attempts count too.
  const { error: logError } = await supabase.from('ai_requests').insert({ user_id: userId })
  if (logError) {
    console.error('request log failed', logError.message)
    return json({ error: 'Could not start the request. Try again.' }, 500)
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY secret is not set')
    return json({ error: UNAVAILABLE }, 503)
  }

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
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: `<goal>${goal}</goal>` }],
      }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (error) {
    console.error('anthropic request failed', error instanceof Error ? error.name : 'unknown')
    return json({ error: UNAVAILABLE }, 502)
  }
  if (!reply.ok) {
    // Log the status only. The body can echo request details.
    console.error('anthropic returned', reply.status)
    return json({ error: UNAVAILABLE }, 502)
  }

  const data = (await reply.json()) as { content?: Array<{ type: string; text?: string }> }
  const text = data.content?.find((block) => block.type === 'text')?.text ?? ''
  const steps = extractIdeas(text)
  if (steps.length === 0) {
    console.error('model reply had no usable steps')
    return json({ error: UNAVAILABLE }, 502)
  }
  return json({ steps })
})
