import { addDays, type DayKey } from '../lib/time'

/** Freezes everyone starts with, and the most they can hold. */
export const MAX_FREEZES = 2
/** Finishing this many days in a row earns back a freeze, up to MAX_FREEZES. */
export const FREEZE_EARN_EVERY = 7

export interface StreakStatus {
  /** Completed days in the current run. A freeze keeps the run alive but adds no day. */
  streak: number
  freezesLeft: number
  /** Missed days a freeze covered, oldest first. */
  freezeDays: DayKey[]
  /** Length of the run that ended most recently, or 0 if none has ended. */
  previousRun: number
}

/**
 * Works out the streak from the days a person finished a step.
 *
 * A missed day with a run in progress uses a freeze if one is left, so the run
 * survives without a gap. When no freeze is left, the run ends. A freeze comes
 * back for every FREEZE_EARN_EVERY days finished in a row, up to MAX_FREEZES.
 *
 * Today counts only if it has a completed step. If it does not yet, the run
 * is still alive from yesterday.
 *
 * Everything is derived from the completed days, so every device agrees and
 * nothing needs storing.
 */
export function streakStatus(completedDays: DayKey[], today: DayKey): StreakStatus {
  const done = new Set(completedDays.filter((day) => day <= today))
  if (done.size === 0) {
    return { streak: 0, freezesLeft: MAX_FREEZES, freezeDays: [], previousRun: 0 }
  }

  const first = [...done].sort()[0]
  let freezes = MAX_FREEZES
  let run = 0
  let previousRun = 0
  const freezeDays: DayKey[] = []

  for (let day = first; day <= today; day = addDays(day, 1)) {
    if (done.has(day)) {
      run++
      if (run % FREEZE_EARN_EVERY === 0 && freezes < MAX_FREEZES) freezes++
    } else if (run > 0 && day < today) {
      if (freezes > 0) {
        freezes--
        freezeDays.push(day)
      } else {
        previousRun = run
        run = 0
      }
    }
  }

  return { streak: run, freezesLeft: freezes, freezeDays, previousRun }
}

/** The streak people see: completed days in the current run. */
export function currentStreak(completedDays: DayKey[], today: DayKey): number {
  return streakStatus(completedDays, today).streak
}
