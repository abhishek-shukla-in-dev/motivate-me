import { ideasFromResponse } from '../../supabase/functions/_shared/stepIdeas'
import { UserError } from '../domain/actions'
import { isSupabaseConfigured, supabase } from './supabase'

const UNAVAILABLE = 'Step ideas are unavailable right now. Write your own step below.'

/** Reads the message the function sent with an error response, if there is one. */
async function serverMessage(error: unknown): Promise<string | null> {
  const response = (error as { context?: unknown } | null)?.context
  if (!(response instanceof Response)) return null
  try {
    const body = (await response.json()) as { error?: unknown }
    return typeof body.error === 'string' ? body.error : null
  } catch {
    return null
  }
}

/** Asks Claude for a few tiny first steps for this goal. Throws a UserError if none come back. */
export async function fetchStepIdeas(goalTitle: string): Promise<string[]> {
  if (!supabase) throw new UserError(UNAVAILABLE)
  const { data, error } = await supabase.functions.invoke('step-ideas', {
    body: { goal: goalTitle },
  })
  if (error) throw new UserError((await serverMessage(error)) ?? UNAVAILABLE)
  const ideas = ideasFromResponse(data)
  if (ideas.length === 0) throw new UserError(UNAVAILABLE)
  return ideas
}

/** Only offered when Supabase is configured. Local mode has no server to ask. */
export const suggestIdeas: ((goalTitle: string) => Promise<string[]>) | undefined = isSupabaseConfigured
  ? fetchStepIdeas
  : undefined
