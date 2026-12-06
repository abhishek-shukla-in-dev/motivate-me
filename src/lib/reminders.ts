import type { DayKey } from './time'

/**
 * Daily reminder settings. Stored on this device only.
 *
 * Reminders fire while the app is open in a browser tab. True background push
 * needs a service worker and a push server, which is out of scope for v1.
 */
export interface ReminderSettings {
  enabled: boolean
  /** Local time in the user's timezone, HH:MM (24-hour). */
  time: string
  lastFiredDay?: DayKey
}

const KEY = 'motivate-me:reminder'
const DEFAULT_SETTINGS: ReminderSettings = { enabled: false, time: '09:00' }

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as ReminderSettings) } : DEFAULT_SETTINGS
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings))
}

/** Current HH:MM in the given timezone. */
export function localClock(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

/** True once per day, after the configured local time. */
export function shouldFireReminder(
  settings: ReminderSettings,
  now: Date,
  timezone: string,
  today: DayKey,
): boolean {
  if (!settings.enabled) return false
  if (settings.lastFiredDay === today) return false
  return localClock(now, timezone) >= settings.time
}
