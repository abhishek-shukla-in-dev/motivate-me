import type { DayKey } from './time'

/*
 * The weekly recap card shows on a person's first visit of the week and can be
 * dismissed for that week. The week's Monday day key is stored in this browser
 * only. Storage can be unavailable, so every call degrades to "not dismissed",
 * which is the safe direction to fail.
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
