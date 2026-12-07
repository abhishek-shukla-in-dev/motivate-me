import { daysBetween, type DayKey } from '../lib/time'

/** The furthest a target day can be set ahead, so a typo like year 2206 is refused. */
export const MAX_TARGET_DAYS_AHEAD = 1095

/** True for a real calendar day written as YYYY-MM-DD (so not 2026-02-30). */
export function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day
}

function plural(count: number): string {
  return `${count} ${count === 1 ? 'day' : 'days'}`
}

/**
 * One calm line about a target day. A passed date is never framed as failure: it just
 * offers a new one.
 */
export function describeTarget(targetDay: DayKey, today: DayKey): string {
  const left = daysBetween(today, targetDay)
  if (left > 1) return `${plural(left)} left`
  if (left === 1) return '1 day left'
  if (left === 0) return 'Target day is today'
  return `Target day was ${plural(-left)} ago. Pick a new one whenever you like.`
}
