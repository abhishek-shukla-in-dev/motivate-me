import type { SupabaseClient } from '@supabase/supabase-js'
import type { Repo } from './repo'
import { createSupabaseOwnerApi } from './owner'
import type {
  AppNotification,
  Badge,
  BadgeKey,
  CheerNote,
  ReactionKind,
  Challenge,
  Checkin,
  Enrollment,
  EnrollmentStatus,
  EventProps,
  Goal,
  FeedbackItem,
  FriendActivity,
  NotificationKind,
  Profile,
  RepeatingStep,
  TinyStep,
  Boost,
  AppSettings,
} from './types'
import { DEFAULT_SETTINGS } from './types'
import { DEFAULT_NOTIFICATION_LIMIT } from '../domain/notifications'
import { ALL_WEEKDAYS, normalizeDaysOfWeek } from '../domain/repeatSchedule'
import type { DayKey } from '../lib/time'
import { UserError } from '../domain/actions'

type Row = Record<string, unknown>

const UNIQUE_VIOLATION = '23505'

/**
 * Rows asked for in one request. The API returns at most 1,000 rows per request (max_rows),
 * so a list that can grow past that has to be read in pages or it is silently cut short.
 */
export const PAGE_SIZE = 1000

/** Supabase-backed repo. Every query relies on RLS; `userId` is only used for inserts. */
export function createSupabaseRepo(client: SupabaseClient, userId: string): Repo {
  async function run<T>(
    promise: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>,
  ): Promise<T> {
    const { data, error } = await promise
    if (error) throw new Error(error.message)
    return data as T
  }

  async function runIgnoringUnique(
    promise: PromiseLike<{ error: { message: string; code?: string } | null }>,
  ): Promise<void> {
    const { error } = await promise
    if (error && error.code !== UNIQUE_VIOLATION) throw new Error(error.message)
  }

  const from = (table: string) => client.from(table)

  /**
   * Reads every row of a list that can outgrow one response, page by page. `page` builds the
   * query for one row range and must order by a unique key, so pages never overlap or skip.
   */
  async function readAll(
    page: (first: number, last: number) => PromiseLike<{ data: Row[] | null; error: { message: string; code?: string } | null }>,
  ): Promise<Row[]> {
    const rows: Row[] = []
    for (let first = 0; ; first += PAGE_SIZE) {
      const got = (await run<Row[] | null>(page(first, first + PAGE_SIZE - 1))) ?? []
      rows.push(...got)
      if (got.length < PAGE_SIZE) return rows
    }
  }

  async function getOffset(day: DayKey): Promise<number> {
    const row = await run<Row | null>(
      from('daily_boost_state')
        .select('offset_count')
        .eq('user_id', userId)
        .eq('day_key', day)
        .maybeSingle(),
    )
    return row ? Number(row.offset_count) : 0
  }

  return {
    owner: createSupabaseOwnerApi(client),

    async getSettings() {
      const rows = await run<Row[]>(from('app_settings').select('key, value'))
      return mapSettings(rows)
    },

    async getProfile() {
      const row = await run<Row>(from('profiles').select('*').eq('id', userId).single())
      return mapProfile(row)
    },

    async completeOnboarding() {
      await runIgnoringUnique(
        from('profiles')
          .update({ onboarded_at: new Date().toISOString() })
          .eq('id', userId)
          .is('onboarded_at', null),
      )
    },

    async updateProfile(patch) {
      const update: Row = {}
      if (patch.displayName !== undefined) update.display_name = patch.displayName
      if (patch.timezone !== undefined) update.timezone = patch.timezone
      if (patch.boostThemes !== undefined) update.boost_themes = patch.boostThemes
      const row = await run<Row>(
        from('profiles').update(update).eq('id', userId).select().single(),
      )
      return mapProfile(row)
    },

    async addXp(amount) {
      await run(client.rpc('add_xp', { p_amount: amount }))
    },

    async listBoosts() {
      const rows = await run<Row[]>(from('boosts').select('*').eq('active', true).order('id'))
      return rows.map(mapBoost)
    },

    async listFavoriteIds() {
      const rows = await run<Row[]>(from('boost_favorites').select('boost_id').eq('user_id', userId))
      return rows.map((r) => String(r.boost_id))
    },

    async toggleFavorite(boostId) {
      const existing = await run<Row[]>(
        from('boost_favorites').select('boost_id').eq('user_id', userId).eq('boost_id', boostId),
      )
      if (existing.length > 0) {
        await run(from('boost_favorites').delete().eq('user_id', userId).eq('boost_id', boostId))
        return false
      }
      await runIgnoringUnique(from('boost_favorites').insert({ user_id: userId, boost_id: boostId }))
      return true
    },

    async listFavoriteNoteIds() {
      const rows = await run<Row[]>(from('note_favorites').select('note_id').eq('user_id', userId))
      return rows.map((r) => String(r.note_id))
    },

    async toggleFavoriteNote(noteId) {
      const existing = await run<Row[]>(
        from('note_favorites').select('note_id').eq('user_id', userId).eq('note_id', noteId),
      )
      if (existing.length > 0) {
        await run(from('note_favorites').delete().eq('user_id', userId).eq('note_id', noteId))
        return false
      }
      await runIgnoringUnique(from('note_favorites').insert({ user_id: userId, note_id: noteId }))
      return true
    },

    async getBoostOffset(day) {
      return getOffset(day)
    },

    async bumpBoostOffset(day) {
      const next = (await getOffset(day)) + 1
      await run(
        from('daily_boost_state').upsert({ user_id: userId, day_key: day, offset_count: next }),
      )
      return next
    },

    async listGoals() {
      const rows = await run<Row[]>(
        from('goals').select('*').eq('user_id', userId).eq('archived', false).order('created_at'),
      )
      return rows.map(mapGoal)
    },

    async createGoal(title) {
      const row = await run<Row>(
        from('goals').insert({ user_id: userId, title }).select().single(),
      )
      return mapGoal(row)
    },

    async listArchivedGoals() {
      const rows = await run<Row[]>(
        from('goals').select('*').eq('user_id', userId).eq('archived', true).order('created_at'),
      )
      return rows.map(mapGoal)
    },

    async renameGoal(id, title) {
      await run(from('goals').update({ title }).eq('id', id).eq('user_id', userId))
    },

    async archiveGoal(id) {
      await run(from('goals').update({ archived: true }).eq('id', id).eq('user_id', userId))
    },

    async restoreGoal(id) {
      await run(
        from('goals').update({ archived: false, completed_at: null }).eq('id', id).eq('user_id', userId),
      )
    },

    async setGoalTarget(id, day) {
      await run(from('goals').update({ target_day: day }).eq('id', id).eq('user_id', userId))
    },

    async completeGoal(id) {
      await run(
        from('goals')
          .update({ archived: true, completed_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', userId)
          .is('completed_at', null),
      )
    },

    async listSteps() {
      const rows = await readAll((first, last) =>
        from('tiny_steps')
          .select('*')
          .eq('user_id', userId)
          .order('created_at')
          .order('id')
          .range(first, last),
      )
      return rows.map(mapStep)
    },

    async addStep(goalId, text, day) {
      const row = await run<Row>(
        from('tiny_steps')
          .insert({ user_id: userId, goal_id: goalId, text, scheduled_for: day })
          .select()
          .single(),
      )
      return mapStep(row)
    },

    async completeStep(id) {
      await run(
        from('tiny_steps')
          .update({ completed_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', userId)
          .is('completed_at', null),
      )
    },

    async updateStepText(id, text) {
      await run(
        from('tiny_steps')
          .update({ text })
          .eq('id', id)
          .eq('user_id', userId)
          .is('completed_at', null),
      )
    },

    async moveStep(id, day) {
      await run(
        from('tiny_steps')
          .update({ scheduled_for: day })
          .eq('id', id)
          .eq('user_id', userId)
          .is('completed_at', null),
      )
    },

    async deleteStep(id) {
      await run(
        from('tiny_steps').delete().eq('id', id).eq('user_id', userId).is('completed_at', null),
      )
    },

    async listRepeatingSteps() {
      const rows = await run<Row[]>(
        from('repeating_steps').select('*').eq('user_id', userId).order('created_at'),
      )
      return rows.map(mapRepeatingStep)
    },

    async createRepeatingStep(goalId, text, daysOfWeek = [...ALL_WEEKDAYS]) {
      const cleanDays = normalizeDaysOfWeek(daysOfWeek)
      const row = await run<Row>(
        from('repeating_steps')
          .insert({
            user_id: userId,
            goal_id: goalId,
            text,
            days_of_week: cleanDays.length > 0 ? cleanDays : [...ALL_WEEKDAYS],
          })
          .select()
          .single(),
      )
      return mapRepeatingStep(row)
    },

    async deleteRepeatingStep(id) {
      await run(from('repeating_steps').delete().eq('id', id).eq('user_id', userId))
    },

    async addRepeatedStep(template, day) {
      // The unique (repeating_id, scheduled_for) index makes this safe to call
      // from two open tabs at once.
      await runIgnoringUnique(
        from('tiny_steps').insert({
          user_id: userId,
          goal_id: template.goalId,
          text: template.text,
          scheduled_for: day,
          repeating_id: template.id,
        }),
      )
    },

    async listChallenges() {
      const rows = await run<Row[]>(from('challenges').select('*').eq('active', true).order('id'))
      return rows.map(mapChallenge)
    },

    async listEnrollments() {
      const rows = await readAll((first, last) =>
        from('challenge_enrollments')
          .select('*')
          .eq('user_id', userId)
          .order('created_at')
          .order('id')
          .range(first, last),
      )
      return rows.map(mapEnrollment)
    },

    async listCheckins() {
      const rows = await readAll((first, last) =>
        from('challenge_checkins')
          .select('*')
          .eq('user_id', userId)
          .order('created_at')
          .order('id')
          .range(first, last),
      )
      return rows.map(mapCheckin)
    },

    async enroll(challengeId, startDay, terms) {
      const { data, error } = await from('challenge_enrollments')
        .insert({
          user_id: userId,
          challenge_id: challengeId,
          start_day: startDay,
          // The database copies these from the challenge; the values here must match.
          duration_days: terms.durationDays,
          xp_reward: terms.xpReward,
        })
        .select()
        .single()
      // The database refuses retired challenges and a fourth active one, with messages written for the user.
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
      return mapEnrollment(data as Row)
    },

    async setEnrollmentStatus(id, status: EnrollmentStatus) {
      await run(
        from('challenge_enrollments').update({ status }).eq('id', id).eq('user_id', userId),
      )
    },

    async checkIn(enrollmentId, dayNumber, day, note) {
      await runIgnoringUnique(
        from('challenge_checkins').insert({
          user_id: userId,
          enrollment_id: enrollmentId,
          day_number: dayNumber,
          day_key: day,
          note: note ?? null,
        }),
      )
    },

    async listBadges() {
      const rows = await run<Row[]>(from('badges').select('*').eq('user_id', userId))
      return rows.map(mapBadge)
    },

    async awardBadge(key: BadgeKey) {
      await runIgnoringUnique(
        from('badges').insert({ user_id: userId, badge_key: key }),
      )
    },

    async listCheerNotes() {
      const rows = await run<Row[]>(
        from('public_cheer_notes').select('*').order('created_at', { ascending: false }).limit(100),
      )
      return rows.map(mapNote)
    },

    async countMyNotes(day?: DayKey) {
      let query = from('cheer_notes')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
      if (day !== undefined) query = query.eq('day_key', day)
      const { count, error } = await query
      if (error) throw new Error(error.message)
      return count ?? 0
    },

    async postNote(body, day) {
      const { data, error } = await from('cheer_notes')
        .insert({ user_id: userId, body, day_key: day })
        .select()
        .single()
      // Errors raised by the database's own guards (word filter, daily limit)
      // are safe to show to the user as they are.
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
      return mapNote(data as Row)
    },

    async reportNote(id) {
      await run(client.rpc('report_cheer_note', { p_note_id: id }))
    },

    async toggleReaction(noteId, kind) {
      const { data, error } = await client.rpc('toggle_note_reaction', { p_note_id: noteId, p_kind: kind })
      // The database's own refusals (hidden note, daily limit) are safe to show as they are.
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
      return data === true
    },

    async listMyReactions(noteIds) {
      if (noteIds.length === 0) return []
      const rows = await run<Row[]>(
        from('note_reactions').select('note_id, kind').eq('user_id', userId).in('note_id', noteIds),
      )
      return rows.map((row) => ({ noteId: String(row.note_id), kind: row.kind as ReactionKind }))
    },

    async getMyBuddy(today) {
      const rows = await run<Row[]>(client.rpc('get_my_buddy', { p_today: today }))
      const row = rows[0]
      if (!row) return null
      return {
        buddyName: String(row.buddy_name),
        doneToday: Boolean(row.done_today),
        activeDaysLast7: Number(row.active_days_last_7 ?? 0),
        cheeredByMeToday: Boolean(row.cheered_by_me_today),
        cheeredMeToday: Boolean(row.cheered_me_today),
        pairedAt: String(row.paired_at),
      }
    },

    async createBuddyInvite() {
      const { data, error } = await client.rpc('create_buddy_invite')
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
      const row = Array.isArray(data) ? (data[0] as Row | undefined) : (data as Row | null)
      if (!row) throw new Error('Could not create an invite code.')
      return { code: String(row.code), expiresAt: String(row.expires_at) }
    },

    async acceptBuddyInvite(code) {
      const { error } = await client.rpc('accept_buddy_invite', { p_code: code })
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
    },

    async sendBuddyCheer(today) {
      const { error } = await client.rpc('send_buddy_cheer', { p_today: today })
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
    },

    async unpairBuddy() {
      const { error } = await client.rpc('unpair_buddy')
      if (error) {
        if (error.code === 'P0001' || error.code === 'P0002') throw new UserError(error.message)
        throw new Error(error.message)
      }
    },

    async listNotifications(limit = DEFAULT_NOTIFICATION_LIMIT) {
      const rows = await run<Row[]>(
        from('notifications')
          .select('id, kind, title, body, href, read_at, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(limit),
      )
      return rows.map(mapNotification)
    },

    async addNotification(input) {
      const row = await run<Row>(
        from('notifications')
          .insert({
            user_id: userId,
            kind: input.kind,
            title: input.title,
            body: input.body ?? null,
            href: input.href ?? null,
          })
          .select('id, kind, title, body, href, read_at, created_at')
          .single(),
      )
      return mapNotification(row)
    },

    async markNotificationRead(id) {
      await run(
        from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', userId)
          .is('read_at', null),
      )
    },

    async markAllNotificationsRead() {
      await run(
        from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('user_id', userId)
          .is('read_at', null),
      )
    },

    async clearNotifications() {
      await run(from('notifications').delete().eq('user_id', userId))
    },

    async trackEvent(name: string, props?: EventProps) {
      try {
        await from('analytics_events').insert({ user_id: userId, name, props: props ?? {} })
      } catch {
        // Analytics must never break the user experience.
      }
    },

    async deleteAccount() {
      await run(client.rpc('delete_my_account'))
    },

    async sendFeedback(body, page) {
      await run(from('feedback').insert({ user_id: userId, body, page }))
    },

    async isOwner() {
      return (await run<boolean>(client.rpc('is_owner'))) === true
    },

    async listFriendsActivity() {
      const rows = await run<Row[]>(client.rpc('friends_activity'))
      return rows.map(mapFriendActivity)
    },

    async listFeedback() {
      const rows = await run<Row[]>(client.rpc('owner_feedback'))
      return rows.map(mapFeedbackItem)
    },

    async listLiveAnnouncements() {
      // Row-level security returns only the live ones.
      const rows = await run<Row[]>(from('announcements').select('id, body, ends_at').order('created_at', { ascending: false }))
      return rows.map((row) => ({
        id: Number(row.id),
        body: String(row.body),
        endsAt: row.ends_at ? String(row.ends_at) : null,
      }))
    },
  }
}

function mapProfile(row: Row): Profile {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    timezone: String(row.timezone),
    xp: Number(row.xp),
    createdAt: String(row.created_at),
    onboardedAt: row.onboarded_at ? String(row.onboarded_at) : null,
    boostThemes: Array.isArray(row.boost_themes) ? (row.boost_themes as string[]) : [],
  }
}

function mapBoost(row: Row): Boost {
  return {
    id: String(row.id),
    text: String(row.text),
    author: String(row.author),
    tags: (row.tags as string[]) ?? [],
  }
}

function mapGoal(row: Row): Goal {
  return {
    id: String(row.id),
    title: String(row.title),
    archived: Boolean(row.archived),
    createdAt: String(row.created_at),
    targetDay: row.target_day ? String(row.target_day) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
  }
}

function mapStep(row: Row): TinyStep {
  return {
    id: String(row.id),
    goalId: String(row.goal_id),
    text: String(row.text),
    scheduledFor: String(row.scheduled_for),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    repeatingId: row.repeating_id ? String(row.repeating_id) : null,
  }
}

function mapFriendActivity(row: Row): FriendActivity {
  return {
    displayName: String(row.display_name),
    lastActiveDay: row.last_active_day ? String(row.last_active_day) : null,
    stepsLast7: Number(row.steps_last_7),
    daysActiveLast7: Number(row.days_active_last_7),
    xp: Number(row.xp),
  }
}

function mapFeedbackItem(row: Row): FeedbackItem {
  return {
    id: Number(row.feedback_id),
    createdAt: String(row.created_at),
    displayName: String(row.display_name),
    page: row.page ? String(row.page) : null,
    body: String(row.body),
    status: row.feedback_status as FeedbackItem['status'],
  }
}

function mapRepeatingStep(row: Row): RepeatingStep {
  const days = normalizeDaysOfWeek(Array.isArray(row.days_of_week) ? (row.days_of_week as number[]) : undefined)
  return {
    id: String(row.id),
    goalId: String(row.goal_id),
    text: String(row.text),
    daysOfWeek: days.length > 0 ? days : [...ALL_WEEKDAYS],
    createdAt: String(row.created_at),
  }
}

function mapChallenge(row: Row): Challenge {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    durationDays: Number(row.duration_days),
    xpReward: Number(row.xp_reward),
  }
}

function mapEnrollment(row: Row): Enrollment {
  return {
    id: String(row.id),
    challengeId: String(row.challenge_id),
    startDay: String(row.start_day),
    status: row.status as EnrollmentStatus,
    durationDays: Number(row.duration_days),
    xpReward: Number(row.xp_reward),
  }
}

function mapCheckin(row: Row): Checkin {
  return {
    enrollmentId: String(row.enrollment_id),
    dayNumber: Number(row.day_number),
    dayKey: String(row.day_key),
    ...(typeof row.note === 'string' && row.note.length > 0 ? { note: row.note } : {}),
  }
}

function mapBadge(row: Row): Badge {
  return {
    key: row.badge_key as BadgeKey,
    earnedAt: String(row.earned_at),
  }
}

function mapNote(row: Row): CheerNote {
  return {
    id: String(row.id),
    body: String(row.body),
    createdAt: String(row.created_at),
    reportCount: Number(row.report_count ?? 0),
    reactions: {
      heart: Number(row.heart_count ?? 0),
      strong: Number(row.strong_count ?? 0),
      thanks: Number(row.thanks_count ?? 0),
    },
  }
}

function mapSettings(rows: Row[]): AppSettings {
  const values = new Map(rows.map((row) => [String(row.key), row.value]))
  return {
    wallEnabled: values.has('wall_enabled') ? values.get('wall_enabled') === true : DEFAULT_SETTINGS.wallEnabled,
    stepIdeasEnabled: values.has('step_ideas_enabled')
      ? values.get('step_ideas_enabled') === true
      : DEFAULT_SETTINGS.stepIdeasEnabled,
    aiDailyGlobalLimit: Number(values.get('ai_daily_global_limit') ?? DEFAULT_SETTINGS.aiDailyGlobalLimit),
  }
}

function mapNotification(row: Row): AppNotification {
  return {
    id: String(row.id),
    kind: row.kind as NotificationKind,
    title: String(row.title),
    body: row.body ? String(row.body) : null,
    href: row.href ? String(row.href) : null,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  }
}
