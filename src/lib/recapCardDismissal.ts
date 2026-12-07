import type { DayKey } from './time'

/*
 * The Monday recap card can be dismissed for its week. The Monday's day key is
 * stored in this browser only. Storage can be unavailable, so every call degrades
 * to "not dismissed", which is the safe direction to fail.
 */

const KEY = 'motivate-me:recap-card-dismissed'

export function isRecapCardDismissed(weekStart: DayKey): boolean {
  try {
    return localStorage.getItem(KEY) === weekStart
  } catch {
    return false
  }
}

export function dismissRecapCard(weekStart: DayKey): void {
  try {
    localStorage.setItem(KEY, weekStart)
  } catch {
    // Not remembered: the card shows again, which is harmless.
  }
}
