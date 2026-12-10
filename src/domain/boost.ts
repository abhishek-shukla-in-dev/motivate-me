import type { Boost } from '../data/types'
import { daysBetween, type DayKey } from '../lib/time'

/** Extra boosts a user can pull per day via "New one". */
export const MAX_NEW_BOOSTS_PER_DAY = 3

/** Number of daily boost cards available in the Today carousel. */
export const DAILY_BOOST_COUNT = 3

/** The most themes a person can choose. The database enforces the same limit. */
export const MAX_BOOST_THEMES = 3

/**
 * A theme narrows the daily boost only when it leaves at least this many to rotate through.
 * Fewer would repeat every few days, so the whole library is used instead.
 */
export const MIN_THEMED_BOOSTS = 5

const EPOCH: DayKey = '1970-01-01'

/** Every theme on offer: the distinct tags of the boosts, sorted. Owner-added tags appear on their own. */
export function boostThemes(boosts: Boost[]): string[] {
  return [...new Set(boosts.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b))
}

/** The boosts that carry any chosen theme, or all of them when that would leave too few. */
export function themedBoosts(boosts: Boost[], themes: string[]): Boost[] {
  const chosen = new Set(themes)
  const matching = boosts.filter((b) => b.tags.some((tag) => chosen.has(tag)))
  return matching.length >= MIN_THEMED_BOOSTS ? matching : boosts
}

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
 *
 * Chosen themes narrow the library first (see themedBoosts). The pick stays the same for the
 * whole day for a given set of themes, but changing the themes can change today's boost.
 */
export function pickDailyBoost(
  allBoosts: Boost[],
  userId: string,
  day: DayKey,
  offset = 0,
  themes: string[] = [],
): Boost | undefined {
  const boosts = themedBoosts(allBoosts, themes)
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

/** Returns up to `count` distinct daily boosts for a user on a given day. */
export function pickDailyBoosts(
  allBoosts: Boost[],
  userId: string,
  day: DayKey,
  count = DAILY_BOOST_COUNT,
  themes: string[] = [],
): Boost[] {
  const seen = new Set<string>()
  const result: Boost[] = []
  for (let offset = 0; offset < count; offset++) {
    const picked = pickDailyBoost(allBoosts, userId, day, offset, themes)
    if (picked && !seen.has(picked.id)) {
      seen.add(picked.id)
      result.push(picked)
    }
  }
  return result
}
