import type { GoalIdea } from '../data/goalIdeas'

/** Ideas whose title the person is not already using for an active goal. Order is kept. */
export function freshGoalIdeas<T extends GoalIdea>(ideas: readonly T[], activeTitles: readonly string[]): T[] {
  const taken = new Set(activeTitles.map((title) => title.trim().toLowerCase()))
  return ideas.filter((idea) => !taken.has(idea.title.trim().toLowerCase()))
}
