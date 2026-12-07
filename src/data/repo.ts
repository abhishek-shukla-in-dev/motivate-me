import type { DayKey } from '../lib/time'
import type {
  Badge,
  BadgeKey,
  Boost,
  CheerNote,
  Challenge,
  Checkin,
  EnrollmentStatus,
  Enrollment,
  EventProps,
  Goal,
  Profile,
  TinyStep,
} from './types'

/**
 * Storage-agnostic data access. Implemented by `localRepo` (localStorage) and
 * `supabaseRepo` (Postgres with RLS). Business rules live in `domain/actions.ts`,
 * not here.
 */
export interface Repo {
  getProfile(): Promise<Profile>
  updateProfile(patch: { displayName?: string; timezone?: string }): Promise<Profile>
  addXp(amount: number): Promise<void>
  /** Marks onboarding as done. Idempotent: the first call sets the time, later calls do nothing. */
  completeOnboarding(): Promise<void>

  listBoosts(): Promise<Boost[]>
  listFavoriteIds(): Promise<string[]>
  toggleFavorite(boostId: string): Promise<boolean>
  getBoostOffset(day: DayKey): Promise<number>
  bumpBoostOffset(day: DayKey): Promise<number>

  listGoals(): Promise<Goal[]>
  createGoal(title: string): Promise<Goal>
  archiveGoal(id: string): Promise<void>
  listSteps(): Promise<TinyStep[]>
  addStep(goalId: string, text: string, day: DayKey): Promise<TinyStep>
  completeStep(id: string): Promise<void>

  listChallenges(): Promise<Challenge[]>
  listEnrollments(): Promise<Enrollment[]>
  listCheckins(): Promise<Checkin[]>
  enroll(challengeId: string, startDay: DayKey): Promise<Enrollment>
  setEnrollmentStatus(id: string, status: EnrollmentStatus): Promise<void>
  checkIn(enrollmentId: string, dayNumber: number, day: DayKey): Promise<void>

  listBadges(): Promise<Badge[]>
  awardBadge(key: BadgeKey): Promise<void>

  listCheerNotes(): Promise<CheerNote[]>
  countMyNotes(day?: DayKey): Promise<number>
  postNote(body: string, day: DayKey): Promise<CheerNote>
  reportNote(id: string): Promise<void>

  trackEvent(name: string, props?: EventProps): Promise<void>
  deleteAccount(): Promise<void>
}
