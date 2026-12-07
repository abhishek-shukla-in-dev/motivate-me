import type { TinyStep } from '../data/types'
import { daysBetween, type DayKey } from '../lib/time'

/** How far back an unfinished step is still offered as "from earlier". */
export const CARRY_OVER_DAYS = 7

/**
 * Unfinished steps from the last few days that the user may want to move to
 * today. Most recent first.
 *
 * Left out on purpose:
 * - finished steps (they are history),
 * - steps of repeating habits (tomorrow's copy appears on its own, so offering
 *   yesterday's too would double up),
 * - steps of archived goals, which are not shown anywhere on Today.
 */
export function carryOverSteps(
  steps: TinyStep[],
  activeGoalIds: ReadonlySet<string>,
  today: DayKey,
): TinyStep[] {
  return steps
    .filter((step) => {
      if (step.completedAt !== null) return false
      if (step.repeatingId) return false
      if (!activeGoalIds.has(step.goalId)) return false
      const age = daysBetween(step.scheduledFor, today)
      return age >= 1 && age <= CARRY_OVER_DAYS
    })
    .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))
}

/** "Yesterday", "3 days ago": how long ago an unfinished step was scheduled. */
export function agoLabel(from: DayKey, today: DayKey): string {
  const days = daysBetween(from, today)
  return days === 1 ? 'Yesterday' : `${days} days ago`
}
