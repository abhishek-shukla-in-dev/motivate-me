import { BOOSTS } from './boostLibrary'
import { CHALLENGES } from './challenges'
import type { Repo } from './repo'
import { localOwnerApi } from './owner'
import { DEFAULT_SETTINGS, REACTION_KINDS } from './types'
import type {
  AppNotification,
  Badge,
  CheerNote,
  ReactionKind,
  Checkin,
  Enrollment,
  EnrollmentStatus,
  EventProps,
  Goal,
  Profile,
  RepeatingStep,
  TinyStep,
} from './types'
import { UserError } from '../domain/actions'
import { MAX_REACTIONS_PER_DAY, REPORT_HIDE_THRESHOLD } from '../domain/moderation'
import { DEFAULT_NOTIFICATION_LIMIT, MAX_NOTIFICATIONS } from '../domain/notifications'
import { ALL_WEEKDAYS, normalizeDaysOfWeek } from '../domain/repeatSchedule'
import { dayKeyFor, type DayKey } from '../lib/time'

export const LOCAL_STORAGE_KEY = 'motivate-me:v1'

interface StoredNote {
  id: string
  userId: string
  body: string
  dayKey: DayKey
  createdAt: string
  reporters: string[]
  hidden: boolean
}

interface LocalState {
  profile: Profile
  favorites: string[]
  /** Added after the first release, so older saved states do not have it. */
  favoriteNotes?: string[]
  boostOffsets: Record<DayKey, number>
  goals: Goal[]
  steps: TinyStep[]
  /** Added after the first release, so older saved states do not have it. */
  repeating?: RepeatingStep[]
  enrollments: Enrollment[]
  checkins: Checkin[]
  badges: Badge[]
  notes: StoredNote[]
  /** Added after the first release, so older saved states do not have it. */
  reactions?: Array<{ noteId: string; kind: ReactionKind; at: string }>
  notifications?: AppNotification[]
  feedback?: Array<{ body: string; page: string | null; createdAt: string }>
  events: Array<{ name: string; props?: EventProps; createdAt: string }>
}

const SAMPLE_NOTES = [
  'You showed up today. That counts more than you think.',
  'Proud of whoever is reading this. Keep going.',
  'Small steps are still steps. Go get yours.',
]

function nowIso(): string {
  return new Date().toISOString()
}

function randomId(): string {
  return globalThis.crypto.randomUUID()
}

function initialState(userId: string, timezone: string): LocalState {
  const createdAt = nowIso()
  return {
    profile: {
      id: userId,
      displayName: 'Friend',
      timezone,
      xp: 0,
      createdAt,
      onboardedAt: null,
      boostThemes: [],
    },
    favorites: [],
    boostOffsets: {},
    goals: [],
    steps: [],
    repeating: [],
    enrollments: [],
    checkins: [],
    badges: [],
    notes: SAMPLE_NOTES.map((body, i) => ({
      id: `seed-${i + 1}`,
      userId: 'seed',
      body,
      dayKey: dayKeyFor(new Date(), timezone),
      createdAt,
      reporters: [],
      hidden: false,
    })),
    events: [],
  }
}

/**
 * Local-only repo for demos and offline use. Everything is stored in a single
 * localStorage entry, scoped to one user id.
 */
export function createLocalRepo(userId: string, timezone: string): Repo {
  function load(): LocalState {
    try {
      const raw = globalThis.localStorage.getItem(LOCAL_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as LocalState
        if (parsed.profile?.id === userId) {
          // Runs saved before terms were stored get them from the catalog.
          parsed.enrollments = parsed.enrollments.map(withTerms)
          // Profiles saved before boost themes existed have none chosen.
          parsed.profile.boostThemes = parsed.profile.boostThemes ?? []
          // Goals saved before target days and finishing existed get empty values.
          parsed.goals = parsed.goals.map((g) => ({
            ...g,
            targetDay: g.targetDay ?? null,
            completedAt: g.completedAt ?? null,
          }))
          // Repeating steps saved before flexible schedules existed repeat every day.
          parsed.repeating = (parsed.repeating ?? []).map((r) => {
            const days = normalizeDaysOfWeek(r.daysOfWeek)
            return { ...r, daysOfWeek: days.length > 0 ? days : [...ALL_WEEKDAYS] }
          })
          return parsed
        }
      }
    } catch {
      // Corrupt state falls through to a fresh state below.
    }
    return initialState(userId, timezone)
  }

  function save(state: LocalState): void {
    globalThis.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))
  }

  function update<T>(fn: (state: LocalState) => T): T {
    const state = load()
    const result = fn(state)
    save(state)
    return result
  }

  return {
    owner: localOwnerApi,

    async listLiveAnnouncements() {
      return []
    },

    async getSettings() {
      return { ...DEFAULT_SETTINGS }
    },

    async getProfile() {
      return load().profile
    },

    async updateProfile(patch) {
      return update((state) => {
        if (patch.displayName !== undefined) state.profile.displayName = patch.displayName
        if (patch.timezone !== undefined) state.profile.timezone = patch.timezone
        if (patch.boostThemes !== undefined) state.profile.boostThemes = [...patch.boostThemes]
        return { ...state.profile }
      })
    },

    async addXp(amount) {
      update((state) => {
        state.profile.xp += amount
      })
    },

    async completeOnboarding() {
      update((state) => {
        state.profile.onboardedAt ??= nowIso()
      })
    },

    async listBoosts() {
      return BOOSTS
    },

    async listFavoriteIds() {
      return load().favorites
    },

    async toggleFavorite(boostId) {
      return update((state) => {
        const exists = state.favorites.includes(boostId)
        state.favorites = exists
          ? state.favorites.filter((id) => id !== boostId)
          : [...state.favorites, boostId]
        return !exists
      })
    },

    async listFavoriteNoteIds() {
      return load().favoriteNotes ?? []
    },

    async toggleFavoriteNote(noteId) {
      return update((state) => {
        const list = state.favoriteNotes ?? []
        const exists = list.includes(noteId)
        state.favoriteNotes = exists ? list.filter((id) => id !== noteId) : [...list, noteId]
        return !exists
      })
    },

    async getBoostOffset(day) {
      return load().boostOffsets[day] ?? 0
    },

    async bumpBoostOffset(day) {
      return update((state) => {
        const next = (state.boostOffsets[day] ?? 0) + 1
        state.boostOffsets[day] = next
        return next
      })
    },

    async listGoals() {
      return load().goals.filter((g) => !g.archived)
    },

    async createGoal(title) {
      return update((state) => {
        const goal: Goal = {
          id: randomId(),
          title,
          archived: false,
          createdAt: nowIso(),
          targetDay: null,
          completedAt: null,
        }
        state.goals.push(goal)
        return goal
      })
    },

    async listArchivedGoals() {
      return load().goals.filter((g) => g.archived)
    },

    async renameGoal(id, title) {
      update((state) => {
        const goal = state.goals.find((g) => g.id === id)
        if (goal) goal.title = title
      })
    },

    async archiveGoal(id) {
      update((state) => {
        const goal = state.goals.find((g) => g.id === id)
        if (goal) goal.archived = true
      })
    },

    async restoreGoal(id) {
      update((state) => {
        const goal = state.goals.find((g) => g.id === id)
        if (goal) {
          goal.archived = false
          goal.completedAt = null
        }
      })
    },

    async setGoalTarget(id, day) {
      update((state) => {
        const goal = state.goals.find((g) => g.id === id)
        if (goal) goal.targetDay = day
      })
    },

    async completeGoal(id) {
      update((state) => {
        const goal = state.goals.find((g) => g.id === id)
        if (goal && goal.completedAt === null) {
          goal.archived = true
          goal.completedAt = nowIso()
        }
      })
    },

    async listSteps() {
      return load().steps
    },

    async addStep(goalId, text, day) {
      return update((state) => {
        const step: TinyStep = {
          id: randomId(),
          goalId,
          text,
          scheduledFor: day,
          completedAt: null,
        }
        state.steps.push(step)
        return step
      })
    },

    async completeStep(id) {
      update((state) => {
        const step = state.steps.find((s) => s.id === id)
        if (step && step.completedAt === null) step.completedAt = nowIso()
      })
    },

    async updateStepText(id, text) {
      update((state) => {
        const step = state.steps.find((s) => s.id === id)
        if (step && step.completedAt === null) step.text = text
      })
    },

    async moveStep(id, day) {
      update((state) => {
        const step = state.steps.find((s) => s.id === id)
        if (step && step.completedAt === null) step.scheduledFor = day
      })
    },

    async deleteStep(id) {
      update((state) => {
        state.steps = state.steps.filter((s) => s.id !== id || s.completedAt !== null)
      })
    },

    async listRepeatingSteps() {
      return load().repeating ?? []
    },

    async createRepeatingStep(goalId, text, daysOfWeek = [...ALL_WEEKDAYS]) {
      return update((state) => {
        const cleanDays = normalizeDaysOfWeek(daysOfWeek)
        const template: RepeatingStep = {
          id: randomId(),
          goalId,
          text,
          daysOfWeek: cleanDays.length > 0 ? cleanDays : [...ALL_WEEKDAYS],
          createdAt: nowIso(),
        }
        state.repeating = [...(state.repeating ?? []), template]
        return template
      })
    },

    async deleteRepeatingStep(id) {
      update((state) => {
        state.repeating = (state.repeating ?? []).filter((t) => t.id !== id)
        for (const step of state.steps) {
          if (step.repeatingId === id) step.repeatingId = null
        }
      })
    },

    async addRepeatedStep(template, day) {
      update((state) => {
        const exists = state.steps.some(
          (s) => s.repeatingId === template.id && s.scheduledFor === day,
        )
        if (exists) return
        state.steps.push({
          id: randomId(),
          goalId: template.goalId,
          text: template.text,
          scheduledFor: day,
          completedAt: null,
          repeatingId: template.id,
        })
      })
    },

    async listChallenges() {
      return CHALLENGES
    },

    async listEnrollments() {
      return load().enrollments
    },

    async listCheckins() {
      return load().checkins
    },

    async enroll(challengeId, startDay, terms) {
      return update((state) => {
        const enrollment: Enrollment = {
          id: randomId(),
          challengeId,
          startDay,
          status: 'active',
          durationDays: terms.durationDays,
          xpReward: terms.xpReward,
        }
        state.enrollments.push(enrollment)
        return enrollment
      })
    },

    async setEnrollmentStatus(id, status: EnrollmentStatus) {
      update((state) => {
        const enrollment = state.enrollments.find((e) => e.id === id)
        if (enrollment) enrollment.status = status
      })
    },

    async checkIn(enrollmentId, dayNumber, day, note) {
      update((state) => {
        const exists = state.checkins.some(
          (c) => c.enrollmentId === enrollmentId && c.dayNumber === dayNumber,
        )
        if (!exists) {
          state.checkins.push({ enrollmentId, dayNumber, dayKey: day, ...(note ? { note } : {}) })
        }
      })
    },

    async listBadges() {
      return load().badges.map((b) => ({ ...b }))
    },

    async awardBadge(key) {
      update((state) => {
        if (!state.badges.some((b) => b.key === key)) {
          state.badges.push({ key, earnedAt: nowIso() })
        }
      })
    },

    async listCheerNotes() {
      const state = load()
      return state
        .notes.filter((n) => !n.hidden)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((n) => toCheerNote(n, state.reactions ?? []))
    },

    async countMyNotes(day) {
      return load().notes.filter(
        (n) => n.userId === userId && (day === undefined || n.dayKey === day),
      ).length
    },

    async postNote(body, day) {
      return update((state) => {
        const note: StoredNote = {
          id: randomId(),
          userId,
          body,
          dayKey: day,
          createdAt: nowIso(),
          reporters: [],
          hidden: false,
        }
        state.notes.push(note)
        return toCheerNote(note, state.reactions ?? [])
      })
    },

    async reportNote(id) {
      update((state) => {
        const note = state.notes.find((n) => n.id === id)
        if (!note || note.reporters.includes(userId)) return
        note.reporters.push(userId)
        if (note.reporters.length >= REPORT_HIDE_THRESHOLD) note.hidden = true
      })
    },

    async toggleReaction(noteId, kind) {
      return update((state) => {
        const note = state.notes.find((n) => n.id === noteId)
        if (!REACTION_KINDS.includes(kind)) throw new UserError('That reaction is not available.')
        if (!note || note.hidden) throw new UserError('That note is not available.')
        const reactions = (state.reactions ??= [])
        const index = reactions.findIndex((r) => r.noteId === noteId && r.kind === kind)
        if (index >= 0) {
          reactions.splice(index, 1)
          return false
        }
        const today = nowIso().slice(0, 10)
        if (reactions.filter((r) => r.at.slice(0, 10) === today).length >= MAX_REACTIONS_PER_DAY) {
          throw new UserError('You have reacted a lot today. Come back tomorrow.')
        }
        reactions.push({ noteId, kind, at: nowIso() })
        return true
      })
    },

    async listMyReactions(noteIds) {
      return (load().reactions ?? [])
        .filter((r) => noteIds.includes(r.noteId))
        .map(({ noteId, kind }) => ({ noteId, kind }))
    },

    async getMyBuddy() {
      return null
    },

    async createBuddyInvite() {
      throw new UserError('Sign in to pair with an accountability buddy.')
    },

    async acceptBuddyInvite() {
      throw new UserError('Sign in to pair with an accountability buddy.')
    },

    async sendBuddyCheer() {
      throw new UserError('Sign in to pair with an accountability buddy.')
    },

    async unpairBuddy() {
      throw new UserError('Sign in to pair with an accountability buddy.')
    },

    async listNotifications(limit = DEFAULT_NOTIFICATION_LIMIT) {
      const items = load().notifications ?? []
      return items.slice(0, Math.max(0, limit))
    },

    async addNotification(input) {
      return update((state) => {
        const item: AppNotification = {
          id: randomId(),
          kind: input.kind,
          title: input.title,
          body: input.body ?? null,
          href: input.href ?? null,
          readAt: null,
          createdAt: nowIso(),
        }
        state.notifications = [item, ...(state.notifications ?? [])].slice(0, MAX_NOTIFICATIONS)
        return item
      })
    },

    async markNotificationRead(id) {
      update((state) => {
        const item = (state.notifications ?? []).find((n) => n.id === id)
        if (item && !item.readAt) item.readAt = nowIso()
      })
    },

    async markAllNotificationsRead() {
      update((state) => {
        const now = nowIso()
        for (const item of state.notifications ?? []) {
          if (!item.readAt) item.readAt = now
        }
      })
    },

    async clearNotifications() {
      update((state) => {
        state.notifications = []
      })
    },

    async trackEvent(name, props) {
      update((state) => {
        state.events = [...state.events.slice(-499), { name, props, createdAt: nowIso() }]
      })
    },

    async deleteAccount() {
      globalThis.localStorage.removeItem(LOCAL_STORAGE_KEY)
    },

    async sendFeedback(body, page) {
      update((state) => {
        state.feedback = [...(state.feedback ?? []), { body, page, createdAt: nowIso() }]
      })
    },

    // Local mode has no owner and no server, so nothing is shared.
    async isOwner() {
      return false
    },

    async listFriendsActivity() {
      return []
    },

    async listFeedback() {
      return []
    },
  }
}

/** Fills in the length and reward for a run saved before they were stored. */
function withTerms(enrollment: Enrollment): Enrollment {
  if (enrollment.durationDays !== undefined && enrollment.xpReward !== undefined) return enrollment
  const challenge = CHALLENGES.find((c) => c.id === enrollment.challengeId)
  return {
    ...enrollment,
    durationDays: enrollment.durationDays ?? challenge?.durationDays ?? 7,
    xpReward: enrollment.xpReward ?? challenge?.xpReward ?? 0,
  }
}

function toCheerNote(note: StoredNote, reactions: Array<{ noteId: string; kind: ReactionKind }>): CheerNote {
  const counts = { heart: 0, strong: 0, thanks: 0 }
  for (const reaction of reactions) {
    if (reaction.noteId === note.id) counts[reaction.kind] += 1
  }
  return {
    id: note.id,
    body: note.body,
    createdAt: note.createdAt,
    reportCount: note.reporters.length,
    reactions: counts,
  }
}
