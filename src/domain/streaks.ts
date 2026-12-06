import { addDays, type DayKey } from '../lib/time'

/**
 * Counts consecutive days with at least one completed step, ending today.
 * If today has no completion yet, the streak is still alive from yesterday.
 */
export function currentStreak(completedDays: DayKey[], today: DayKey): number {
  const days = new Set(completedDays)
  let cursor = days.has(today) ? today : addDays(today, -1)
  let count = 0
  while (days.has(cursor)) {
    count++
    cursor = addDays(cursor, -1)
  }
  return count
}
