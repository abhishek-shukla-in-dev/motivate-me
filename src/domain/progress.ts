import { BADGE_KEYS, type BadgeKey } from '../data/types'

export const XP = {
  TINY_STEP: 10,
  CHECKIN: 15,
} as const

/** Level 1 starts at 0 XP. Each level needs more XP than the last (50 * (level - 1)^2 total). */
export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1
}

export function xpForLevel(level: number): number {
  return 50 * (level - 1) ** 2
}

export function levelProgress(xp: number) {
  const level = levelForXp(xp)
  const start = xpForLevel(level)
  const end = xpForLevel(level + 1)
  const percent = Math.min(100, Math.round(((xp - start) / (end - start)) * 100))
  return { level, nextLevelXp: end, percent }
}

export interface BadgeStats {
  completedSteps: number
  currentStreak: number
  completedChallenges: number
  notesPosted: number
  favorites: number
  goalsCompleted: number
  /** Repeating steps the person has set up, including ones they have since stopped. */
  repeatingSteps: number
  hasBuddy: boolean
}

export const BADGE_INFO: Record<BadgeKey, { label: string; description: string }> = {
  first_step: { label: 'First Step', description: 'Completed your first tiny step.' },
  streak_3: { label: 'On a Roll', description: 'Completed tiny steps 3 days in a row.' },
  challenge_complete: { label: 'Challenger', description: 'Finished a challenge.' },
  first_note: { label: 'Cheerleader', description: 'Posted your first note on the wall.' },
  collector: { label: 'Collector', description: 'Favorited 5 boosts.' },
  goal_done: { label: 'Finisher', description: 'Marked a goal done.' },
  week_warrior: { label: 'Week Warrior', description: 'Completed tiny steps 7 days in a row.' },
  habit_builder: { label: 'Habit Builder', description: 'Set up a step that repeats.' },
  better_together: { label: 'Better Together', description: 'Paired with an accountability buddy.' },
  encourager: { label: 'Encourager', description: 'Posted 5 notes on the wall.' },
  goal_getter: { label: 'Goal Getter', description: 'Marked 3 goals done.' },
}

/** Returns every badge whose rule is satisfied by the given stats. */
export function earnedBadgeKeys(stats: BadgeStats): BadgeKey[] {
  const rules: Record<BadgeKey, boolean> = {
    first_step: stats.completedSteps >= 1,
    streak_3: stats.currentStreak >= 3,
    challenge_complete: stats.completedChallenges >= 1,
    first_note: stats.notesPosted >= 1,
    collector: stats.favorites >= 5,
    goal_done: stats.goalsCompleted >= 1,
    week_warrior: stats.currentStreak >= 7,
    habit_builder: stats.repeatingSteps >= 1,
    better_together: stats.hasBuddy,
    encourager: stats.notesPosted >= 5,
    goal_getter: stats.goalsCompleted >= 3,
  }
  return BADGE_KEYS.filter((key) => rules[key])
}
