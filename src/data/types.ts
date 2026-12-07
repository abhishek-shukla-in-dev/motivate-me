import type { DayKey } from '../lib/time'

export interface Profile {
  id: string
  displayName: string
  timezone: string
  xp: number
  createdAt: string
  /** Set when the user finishes their first step or skips the first run. Null until then. */
  onboardedAt: string | null
}

export interface Boost {
  id: string
  text: string
  author: string
  tags: string[]
}

export interface Goal {
  id: string
  title: string
  archived: boolean
  createdAt: string
}

export interface TinyStep {
  id: string
  goalId: string
  text: string
  scheduledFor: DayKey
  completedAt: string | null
  /** Set when this step is a day's copy of a "repeat every day" step. */
  repeatingId?: string | null
}

/** A step that reappears every day until the user stops repeating it. */
export interface RepeatingStep {
  id: string
  goalId: string
  text: string
  createdAt: string
}

export interface Challenge {
  id: string
  title: string
  description: string
  durationDays: number
  xpReward: number
}

export type EnrollmentStatus = 'active' | 'completed' | 'ended'

export interface Enrollment {
  id: string
  challengeId: string
  startDay: DayKey
  status: EnrollmentStatus
}

export interface Checkin {
  enrollmentId: string
  dayNumber: number
  dayKey: DayKey
}

export const BADGE_KEYS = [
  'first_step',
  'streak_3',
  'challenge_complete',
  'first_note',
  'collector',
] as const

export type BadgeKey = (typeof BADGE_KEYS)[number]

export interface Badge {
  key: BadgeKey
  earnedAt: string
}

export interface CheerNote {
  id: string
  body: string
  createdAt: string
  reportCount: number
}

/** What the app owner sees about a friend. Counts only: never goal, step or note text. */
export interface FriendActivity {
  displayName: string
  /** Day of the latest finished step, or null if none. */
  lastActiveDay: DayKey | null
  stepsLast7: number
  daysActiveLast7: number
  xp: number
}

export interface FeedbackItem {
  createdAt: string
  displayName: string
  page: string | null
  body: string
}

export interface EventProps {
  [key: string]: string | number | boolean
}
