import { isoWeekday, type DayKey, type Weekday } from '../lib/time'

export const ALL_WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]
export const WEEKDAYS_ONLY: readonly Weekday[] = [1, 2, 3, 4, 5]
export const WEEKENDS_ONLY: readonly Weekday[] = [6, 7]

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
}

export const WEEKDAY_FULL: Record<Weekday, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

/** Keeps valid ISO weekdays (1..7), deduplicated and sorted Mon..Sun. */
export function normalizeDaysOfWeek(days: readonly number[] | null | undefined): Weekday[] {
  if (!Array.isArray(days)) return []
  const seen = new Set<Weekday>()
  for (const d of days) {
    if (Number.isInteger(d) && d >= 1 && d <= 7) seen.add(d as Weekday)
  }
  return [...seen].sort((a, b) => a - b)
}

export function sameDays(a: readonly Weekday[], b: readonly Weekday[]): boolean {
  return a.length === b.length && a.every((d, i) => d === b[i])
}

/** True when a repeating step with `days` should appear on `day`. */
export function isScheduledOn(days: readonly Weekday[], day: DayKey): boolean {
  return days.includes(isoWeekday(day))
}

/** Human-readable schedule label for UI cards and toasts. */
export function formatRepeatSchedule(days: readonly Weekday[]): string {
  const clean = normalizeDaysOfWeek(days)
  if (clean.length === 0 || sameDays(clean, ALL_WEEKDAYS)) return 'Every day'
  if (sameDays(clean, WEEKDAYS_ONLY)) return 'Weekdays'
  if (sameDays(clean, WEEKENDS_ONLY)) return 'Weekends'
  return clean.map((d) => WEEKDAY_SHORT[d]).join(', ')
}
