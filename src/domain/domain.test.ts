import { describe, expect, it } from 'vitest'
import { BOOSTS } from '../data/boostLibrary'
import { CHALLENGES } from '../data/challenges'
import { MAX_NEW_BOOSTS_PER_DAY, pickDailyBoost } from './boost'
import { checkNote, MAX_NOTE_LENGTH, shouldHideNote } from './moderation'
import { earnedBadgeKeys, levelForXp, xpForLevel } from './progress'
import { currentStreak } from './streaks'
import { addDays } from '../lib/time'

describe('content library', () => {
  it('ships 100 boosts with unique ids', () => {
    expect(BOOSTS).toHaveLength(100)
    expect(new Set(BOOSTS.map((b) => b.id)).size).toBe(100)
  })

  it('ships challenges of one to three weeks with unique ids', () => {
    expect(CHALLENGES).toHaveLength(16)
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(16)
    expect(CHALLENGES.every((c) => c.durationDays >= 7 && c.durationDays <= 21)).toBe(true)
    expect(new Set(CHALLENGES.map((c) => c.durationDays))).toEqual(new Set([7, 14, 21]))
  })

  it('has a 14-day and a 21-day challenge for people who want longer runs', () => {
    expect(CHALLENGES.filter((c) => c.durationDays === 14)).toHaveLength(2)
    expect(CHALLENGES.filter((c) => c.durationDays === 21)).toHaveLength(2)
  })
})

describe('pickDailyBoost', () => {
  const day = '2026-12-06'

  it('returns the same boost all day for a user', () => {
    const first = pickDailyBoost(BOOSTS, 'user-a', day)
    const again = pickDailyBoost(BOOSTS, 'user-a', day)
    expect(first?.id).toBe(again?.id)
  })

  it('does not repeat a boost within one full cycle of days', () => {
    const seen = new Set<string>()
    for (let i = 0; i < BOOSTS.length; i++) {
      const boost = pickDailyBoost(BOOSTS, 'user-a', addDays(day, i))
      expect(boost).toBeDefined()
      seen.add(boost!.id)
    }
    expect(seen.size).toBe(BOOSTS.length)
  })

  it('gives different users different sequences', () => {
    const a = pickDailyBoost(BOOSTS, 'user-a', day)
    const b = pickDailyBoost(BOOSTS, 'user-b', day)
    expect(a?.id).not.toBe(b?.id)
  })

  it('gives a different boost when the user pulls a new one', () => {
    const base = pickDailyBoost(BOOSTS, 'user-a', day, 0)
    const pulled = pickDailyBoost(BOOSTS, 'user-a', day, 1)
    expect(pulled?.id).not.toBe(base?.id)
  })

  it('stays within the allowed number of pulls', () => {
    expect(MAX_NEW_BOOSTS_PER_DAY).toBeGreaterThan(0)
    for (let offset = 0; offset <= MAX_NEW_BOOSTS_PER_DAY; offset++) {
      expect(pickDailyBoost(BOOSTS, 'user-a', day, offset)).toBeDefined()
    }
  })

  it('returns undefined for an empty library', () => {
    expect(pickDailyBoost([], 'user-a', day)).toBeUndefined()
  })
})

describe('currentStreak', () => {
  const today = '2026-12-06'

  it('counts consecutive days ending today', () => {
    expect(currentStreak(['2026-12-04', '2026-12-05', '2026-12-06'], today)).toBe(3)
  })

  it('stays alive from yesterday when today is not done yet', () => {
    expect(currentStreak(['2026-12-04', '2026-12-05'], today)).toBe(2)
  })

  it('resets once the freezes are used up', () => {
    // Three missed days in a row: two freezes cover the first two, the third ends the run.
    expect(currentStreak(['2026-12-02', '2026-12-03', '2026-12-04'], '2026-12-08')).toBe(0)
  })

  it('ignores duplicate days', () => {
    expect(currentStreak(['2026-12-06', '2026-12-06'], today)).toBe(1)
  })
})

describe('progress', () => {
  it('starts at level 1 and rises with XP', () => {
    expect(levelForXp(0)).toBe(1)
    expect(levelForXp(xpForLevel(2))).toBe(2)
    expect(levelForXp(xpForLevel(3) - 1)).toBe(2)
    expect(levelForXp(xpForLevel(3))).toBe(3)
  })

  it('awards badges only when their rule is met', () => {
    const none = earnedBadgeKeys({
      completedSteps: 0,
      currentStreak: 0,
      completedChallenges: 0,
      notesPosted: 0,
      favorites: 0,
      goalsCompleted: 0,
      repeatingSteps: 0,
      hasBuddy: false,
    })
    expect(none).toEqual([])

    const some = earnedBadgeKeys({
      completedSteps: 4,
      currentStreak: 3,
      completedChallenges: 0,
      notesPosted: 1,
      favorites: 4,
      goalsCompleted: 0,
      repeatingSteps: 0,
      hasBuddy: false,
    })
    expect(some).toEqual(['first_step', 'streak_3', 'first_note'])

    const finisher = earnedBadgeKeys({
      completedSteps: 0,
      currentStreak: 0,
      completedChallenges: 0,
      notesPosted: 0,
      favorites: 0,
      goalsCompleted: 1,
      repeatingSteps: 0,
      hasBuddy: false,
    })
    expect(finisher).toEqual(['goal_done'])
  })

  it('awards the newer badges at their thresholds', () => {
    const base = {
      completedSteps: 0,
      currentStreak: 0,
      completedChallenges: 0,
      notesPosted: 0,
      favorites: 0,
      goalsCompleted: 0,
      repeatingSteps: 0,
      hasBuddy: false,
    }
    expect(earnedBadgeKeys({ ...base, currentStreak: 6 })).not.toContain('week_warrior')
    expect(earnedBadgeKeys({ ...base, currentStreak: 7 })).toEqual(['streak_3', 'week_warrior'])
    expect(earnedBadgeKeys({ ...base, repeatingSteps: 1 })).toEqual(['habit_builder'])
    expect(earnedBadgeKeys({ ...base, hasBuddy: true })).toEqual(['better_together'])
    expect(earnedBadgeKeys({ ...base, notesPosted: 4 })).not.toContain('encourager')
    expect(earnedBadgeKeys({ ...base, notesPosted: 5 })).toEqual(['first_note', 'encourager'])
    expect(earnedBadgeKeys({ ...base, goalsCompleted: 2 })).toEqual(['goal_done'])
    expect(earnedBadgeKeys({ ...base, goalsCompleted: 3 })).toEqual(['goal_done', 'goal_getter'])
  })
})

describe('checkNote', () => {
  it('trims and collapses whitespace', () => {
    const result = checkNote('  you   got   this  ')
    expect(result).toEqual({ ok: true, body: 'you got this' })
  })

  it('rejects empty notes', () => {
    expect(checkNote('   ').ok).toBe(false)
  })

  it('rejects notes over the length limit', () => {
    expect(checkNote('a'.repeat(MAX_NOTE_LENGTH + 1)).ok).toBe(false)
    expect(checkNote('a'.repeat(MAX_NOTE_LENGTH)).ok).toBe(true)
  })

  it('rejects banned words as whole words only', () => {
    expect(checkNote('you are an idiot').ok).toBe(false)
    expect(checkNote('a little dieting tip is fine').ok).toBe(true)
  })
})

describe('shouldHideNote', () => {
  it('hides a note once it reaches the report threshold', () => {
    expect(shouldHideNote(2)).toBe(false)
    expect(shouldHideNote(3)).toBe(true)
  })
})
