import type { Boost } from '../data/types'
import { daysBetween, type DayKey } from '../lib/time'

/** Extra boosts a user can pull per day via "New one". */
export const MAX_NEW_BOOSTS_PER_DAY = 3

const EPOCH: DayKey = '1970-01-01'

/** FNV-1a 32-bit hash. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Small seeded PRNG (mulberry32) returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Deterministic Fisher-Yates shuffle of ids for a given seed string. */
export function shuffleIds(ids: string[], seed: string): string[] {
  const rand = seededRandom(hashString(seed))
  const out = [...ids]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Picks the boost for a user on a given day.
 *
 * The library is shuffled once per user (so every user sees a different order).
 * Each day advances one position, so the same boost stays for the whole day and
 * a full library cycle passes before any boost repeats. Each "New one" press
 * moves the position forward by a fixed step, so extra pulls land on different
 * boosts from the default sequence.
 */
export function pickDailyBoost(
  boosts: Boost[],
  userId: string,
  day: DayKey,
  offset = 0,
): Boost | undefined {
  const count = boosts.length
  if (count === 0) return undefined

  const order = shuffleIds(
    boosts.map((b) => b.id),
    userId,
  )
  const step = Math.max(1, Math.floor(count / (MAX_NEW_BOOSTS_PER_DAY + 1)))
  const dayNumber = daysBetween(EPOCH, day)
  const position = (((dayNumber + offset * step) % count) + count) % count
  const id = order[position]
  return boosts.find((b) => b.id === id)
}
