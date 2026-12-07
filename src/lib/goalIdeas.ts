import type { GoalIdea } from '../data/goalIdeas'
import { UserError } from '../domain/actions'
import { goalIdeasFromResponse } from '../../supabase/functions/_shared/goalIdeas'
import { functionErrorMessage } from './errors'
import { isSupabaseConfigured, supabase } from './supabase'

const UNAVAILABLE = 'Goal ideas are unavailable right now. Write your own goal above.'

/**
 * Asks Claude for new goal ideas. Only the titles of the person's active goals are
 * sent, so the ideas do not repeat them. Throws a UserError if none come back.
 */
export async function fetchGoalIdeas(activeTitles: string[]): Promise<GoalIdea[]> {
  if (!supabase) throw new UserError(UNAVAILABLE)
  const { data, error } = await supabase.functions.invoke('goal-ideas', {
    body: { goals: activeTitles },
  })
  if (error) throw new UserError((await functionErrorMessage(error)) ?? UNAVAILABLE)
  const ideas = goalIdeasFromResponse(data, activeTitles)
  if (ideas.length === 0) throw new UserError(UNAVAILABLE)
  return ideas
}

/** Only offered when Supabase is configured. Local mode has no server to ask. */
export const askForGoalIdeas: ((activeTitles: string[]) => Promise<GoalIdea[]>) | undefined = isSupabaseConfigured
  ? fetchGoalIdeas
  : undefined
