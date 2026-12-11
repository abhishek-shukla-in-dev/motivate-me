import type { DayKey, Weekday } from '../lib/time'

export interface Profile {
  id: string
  displayName: string
  timezone: string
  xp: number
  createdAt: string
  /** Set when the user finishes their first step or skips the first run. Null until then. */
  onboardedAt: string | null
  /** Up to three boost tags the person likes. Empty means no preference. */
  boostThemes: string[]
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
  /** Put away. A finished goal is archived too; completedAt tells the two apart. */
  archived: boolean
  createdAt: string
  /** The day the person wants to reach the goal by, if they chose one. */
  targetDay: DayKey | null
  /** When the person marked the goal done. Null for goals that are active or just put away. */
  completedAt: string | null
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

/** A step that reappears on chosen days of the week (1 = Mon .. 7 = Sun) until stopped. */
export interface RepeatingStep {
  id: string
  goalId: string
  text: string
  daysOfWeek: Weekday[]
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

/** A challenge's length and reward, copied when a run starts. */
export interface ChallengeTerms {
  durationDays: number
  xpReward: number
}

export interface Enrollment extends ChallengeTerms {
  id: string
  challengeId: string
  startDay: DayKey
  status: EnrollmentStatus
}

export interface Checkin {
  enrollmentId: string
  dayNumber: number
  dayKey: DayKey
  /** Optional private note the user wrote when checking in. Absent when they left it blank. */
  note?: string
}

export const BADGE_KEYS = [
  'first_step',
  'streak_3',
  'challenge_complete',
  'first_note',
  'collector',
  'goal_done',
  'week_warrior',
  'habit_builder',
  'better_together',
  'encourager',
  'goal_getter',
] as const

export type BadgeKey = (typeof BADGE_KEYS)[number]

export interface Badge {
  key: BadgeKey
  earnedAt: string
}

/** The ways to react to a wall note. The database accepts exactly these. */
export const REACTION_KINDS = ['heart', 'strong', 'thanks'] as const
export type ReactionKind = (typeof REACTION_KINDS)[number]

export interface CheerNote {
  id: string
  body: string
  createdAt: string
  reportCount: number
  /** How many people reacted with each kind. Anonymous: only the counts are known. */
  reactions: Record<ReactionKind, number>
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

export type FeedbackStatus = 'new' | 'reviewed' | 'done'

export interface FeedbackItem {
  id: number
  createdAt: string
  displayName: string
  page: string | null
  body: string
  status: FeedbackStatus
}

/** A short message from the app owner, shown to everyone while it is live. */
export interface Announcement {
  id: number
  body: string
  /** Null when the owner keeps it up until ending it. */
  endsAt: string | null
}

export interface EventProps {
  [key: string]: string | number | boolean
}

/** Switches the app owner controls. Everyone reads them; only the owner changes them. */
export interface AppSettings {
  /** When false, the wall takes no new notes. */
  wallEnabled: boolean
  /** When false, "Get step ideas" is hidden and the server refuses the request. */
  stepIdeasEnabled: boolean
  /** Step-idea requests allowed per day across all users. */
  aiDailyGlobalLimit: number
}

/** Used in local mode, and before the first load. Matches the migration defaults. */
export const DEFAULT_SETTINGS: AppSettings = {
  wallEnabled: true,
  stepIdeasEnabled: true,
  aiDailyGlobalLimit: 200,
}

/** A short-lived code someone shares with one friend to pair up. */
export interface BuddyInvite {
  code: string
  expiresAt: string
}

/** What you see about your paired 1:1 accountability buddy. Never goals, steps or notes. */
export interface BuddyStatus {
  buddyName: string
  doneToday: boolean
  activeDaysLast7: number
  cheeredByMeToday: boolean
  cheeredMeToday: boolean
  pairedAt: string
}

/** Allowed in-app notification event kinds. Matches the database check constraint. */
export const NOTIFICATION_KINDS = [
  'step_added',
  'step_completed',
  'goal_added',
  'goal_completed',
  'challenge_joined',
  'challenge_checkin',
  'challenge_completed',
  'badge_earned',
  'wall_posted',
  'profile_updated',
  'buddy_paired',
  'buddy_cheered',
] as const

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

/** One persistent in-app notification shown in the header notification center. */
export interface AppNotification {
  id: string
  kind: NotificationKind
  title: string
  body: string | null
  /** Optional internal route path to open when the notification is clicked. */
  href: string | null
  readAt: string | null
  createdAt: string
}

export interface NewNotification {
  kind: NotificationKind
  title: string
  body?: string | null
  href?: string | null
}
