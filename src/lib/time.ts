/** A calendar day in YYYY-MM-DD form, interpreted in the user's timezone. */
export type DayKey = string

/** Returns the calendar day for `date` as seen in `timezone`. */
export function dayKeyFor(date: Date, timezone: string): DayKey {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Formats a YYYY-MM-DD day as "Nov 30". UTC keeps the date from shifting. */
export function formatDay(day: DayKey): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function addDays(day: DayKey, amount: number): DayKey {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: DayKey, to: DayKey): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return Math.round(ms / 86_400_000)
}

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}

export function detectTimezone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return tz && isValidTimezone(tz) ? tz : 'UTC'
}

/** ISO weekday: 1 = Monday through 7 = Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** Returns the ISO weekday (1 = Monday .. 7 = Sunday) for a calendar day. */
export function isoWeekday(day: DayKey): Weekday {
  const utcDay = new Date(`${day}T00:00:00Z`).getUTCDay()
  return (utcDay === 0 ? 7 : utcDay) as Weekday
}

/** Returns the Monday starting the ISO week that contains `day`. */
export function weekStartMonday(day: DayKey): DayKey {
  return addDays(day, -(isoWeekday(day) - 1))
}

/** True when the calendar day falls on a Monday. The day key is already in the user's timezone. */
export function isMonday(day: DayKey): boolean {
  return isoWeekday(day) === 1
}
