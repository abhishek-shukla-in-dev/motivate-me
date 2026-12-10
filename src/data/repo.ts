import type { DayKey, Weekday } from '../lib/time'
import type { OwnerApi } from './owner'
import type {
  AppNotification,
  Badge,
  BadgeKey,
  Boost,
  BuddyInvite,
  BuddyStatus,
  CheerNote,
  ReactionKind,
  Challenge,
  Checkin,
  EnrollmentStatus,
  Enrollment,
  EventProps,
  Goal,
  Announcement,
  FeedbackItem,
  AppSettings,
  ChallengeTerms,
  FriendActivity,
  NewNotification,
  Profile,
  RepeatingStep,
  TinyStep,
} from './types'

/**
 * Storage-agnostic data access. Implemented by `localRepo` (localStorage) and
 * `supabaseRepo` (Postgres with RLS). Business rules live in `domain/actions.ts`,
 * not here.
 */
export interface Repo {
  getProfile(): Promise<Profile>
  updateProfile(patch: { displayName?: string; timezone?: string; boostThemes?: string[] }): Promise<Profile>
  addXp(amount: number): Promise<void>
  /** Marks onboarding as done. Idempotent: the first call sets the time, later calls do nothing. */
  completeOnboarding(): Promise<void>

  listBoosts(): Promise<Boost[]>
  listFavoriteIds(): Promise<string[]>
  toggleFavorite(boostId: string): Promise<boolean>
  listFavoriteNoteIds(): Promise<string[]>
  toggleFavoriteNote(noteId: string): Promise<boolean>
  getBoostOffset(day: DayKey): Promise<number>
  bumpBoostOffset(day: DayKey): Promise<number>

  /** Active goals only. */
  listGoals(): Promise<Goal[]>
  listArchivedGoals(): Promise<Goal[]>
  createGoal(title: string): Promise<Goal>
  renameGoal(id: string, title: string): Promise<void>
  archiveGoal(id: string): Promise<void>
  /** Brings an archived or finished goal back. A finished goal loses its finished mark. */
  restoreGoal(id: string): Promise<void>
  /** Sets or clears (null) the day the goal should be reached by. */
  setGoalTarget(id: string, day: DayKey | null): Promise<void>
  /** Marks the goal done and archives it. A goal that is already done keeps its first date. */
  completeGoal(id: string): Promise<void>
  listSteps(): Promise<TinyStep[]>
  addStep(goalId: string, text: string, day: DayKey): Promise<TinyStep>
  completeStep(id: string): Promise<void>
  /** Changes the text of an unfinished step. Finished steps are left alone. */
  updateStepText(id: string, text: string): Promise<void>
  /** Reschedules an unfinished step. Finished steps are left alone. */
  moveStep(id: string, day: DayKey): Promise<void>
  /** Deletes an unfinished step. Finished steps are history and are kept. */
  deleteStep(id: string): Promise<void>

  listRepeatingSteps(): Promise<RepeatingStep[]>
  createRepeatingStep(goalId: string, text: string, daysOfWeek?: Weekday[]): Promise<RepeatingStep>
  /** Stops repeating. Existing copies stay as ordinary steps. */
  deleteRepeatingStep(id: string): Promise<void>
  /** Creates the repeating step's copy for `day`. Does nothing if it already exists. */
  addRepeatedStep(template: RepeatingStep, day: DayKey): Promise<void>

  listChallenges(): Promise<Challenge[]>
  listEnrollments(): Promise<Enrollment[]>
  listCheckins(): Promise<Checkin[]>
  /** Starts a run. The terms are copied from the challenge, so later edits don't change this run. */
  enroll(challengeId: string, startDay: DayKey, terms: ChallengeTerms): Promise<Enrollment>
  setEnrollmentStatus(id: string, status: EnrollmentStatus): Promise<void>
  checkIn(enrollmentId: string, dayNumber: number, day: DayKey, note?: string): Promise<void>

  listBadges(): Promise<Badge[]>
  awardBadge(key: BadgeKey): Promise<void>

  listCheerNotes(): Promise<CheerNote[]>
  countMyNotes(day?: DayKey): Promise<number>
  postNote(body: string, day: DayKey): Promise<CheerNote>
  reportNote(id: string): Promise<void>
  /**
   * Turns the person's reaction on a visible note on if it was off, and off if it was on.
   * Resolves true when it is now on. Hidden or missing notes are refused, and a person can add
   * at most 60 reactions a day (taking one back always works).
   */
  toggleReaction(noteId: string, kind: ReactionKind): Promise<boolean>
  /** Which reactions the signed-in person has on the given notes. Nobody else's are ever visible. */
  listMyReactions(noteIds: string[]): Promise<Array<{ noteId: string; kind: ReactionKind }>>

  /** Opt-in 1:1 accountability buddy. Local mode stays unpaired. */
  getMyBuddy(today: DayKey): Promise<BuddyStatus | null>
  createBuddyInvite(): Promise<BuddyInvite>
  acceptBuddyInvite(code: string): Promise<void>
  sendBuddyCheer(today: DayKey): Promise<void>
  unpairBuddy(): Promise<void>

  /** Persistent in-app notifications, newest first. */
  listNotifications(limit?: number): Promise<AppNotification[]>
  addNotification(input: NewNotification): Promise<AppNotification>
  markNotificationRead(id: string): Promise<void>
  markAllNotificationsRead(): Promise<void>
  clearNotifications(): Promise<void>

  trackEvent(name: string, props?: EventProps): Promise<void>
  deleteAccount(): Promise<void>

  /** Sends a note to the app owner. Anyone signed in can send; only the owner can read. */
  sendFeedback(body: string, page: string | null): Promise<void>
  /** True only for the app owner. Always false in local mode. */
  isOwner(): Promise<boolean>
  /** Owner only. Counts per friend, never their goals, steps or notes. */
  listFriendsActivity(): Promise<FriendActivity[]>
  /** Owner only. Most recent first. */
  listFeedback(): Promise<FeedbackItem[]>

  /** Announcements that are live right now. The database only returns live ones. */
  listLiveAnnouncements(): Promise<Announcement[]>
  /** The owner's switches. Readable by everyone signed in; local mode uses the defaults. */
  getSettings(): Promise<AppSettings>

  /** Owner-only operations (moderation, accounts, content). Each one is refused server-side for anyone else. */
  owner: OwnerApi
}
