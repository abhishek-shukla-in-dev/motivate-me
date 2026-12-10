import type { SupabaseClient } from '@supabase/supabase-js'
import { UserError } from '../domain/actions'
import { functionErrorMessage } from '../lib/errors'
import type { FeedbackStatus } from './types'

/**
 * Owner-only operations. Every method is backed by a database function or by
 * the owner-admin Edge Function. Both check the caller against `app_owners`,
 * so these are safe to expose to the client: a non-owner gets a refusal, never data.
 *
 * Local mode has no owner, so the reads return nothing and the writes refuse.
 */

export type NoteStatus = 'visible' | 'hidden'

export interface ReportedNote {
  id: string
  body: string
  authorName: string
  createdAt: string
  reportCount: number
  status: NoteStatus
}

/** Display name and counts only. Never an email address, goal, step or note. */
export interface AccountSummary {
  id: string
  name: string
  email?: string | null
  joinedAt: string
  lastSignInAt: string | null
  isBlocked: boolean
  isOwnerAccount: boolean
  stepsLast7: number
  xp: number
}

export type SettingKey = 'wall_enabled' | 'step_ideas_enabled' | 'ai_daily_global_limit'

/** Last 24 hours of step-idea requests. Cost is an estimate from list prices. */
export interface AiUsage {
  requestsLastDay: number
  inputTokens: number
  outputTokens: number
  estimatedUsd: number
  globalDailyLimit: number
}

/** Aggregate-only product health metrics. Counts only: never user text or emails. */
export interface OwnerInsights {
  weeklyActive: Array<{ weekStart: string; activeUsers: number; stepsCompleted: number }>
  challenges: Array<{ id: string; title: string; totalRuns: number; activeRuns: number; completedRuns: number }>
  wallLast30d: {
    notesPosted: number
    reactions: { heart: number; strong: number; thanks: number }
  }
  aiLast30d: Array<{ weekStart: string; requests: number; errors: number; estimatedUsd: number }>
}

export interface OwnerBoost {
  id: string
  text: string
  author: string
  tags: string[]
  active: boolean
}

export interface OwnerChallenge {
  id: string
  title: string
  description: string
  durationDays: number
  xpReward: number
  active: boolean
}

export interface OwnerContent {
  boosts: OwnerBoost[]
  challenges: OwnerChallenge[]
}

export interface BoostInput extends Omit<OwnerBoost, 'active'> {
  active: boolean
}

export interface ChallengeInput extends Omit<OwnerChallenge, 'active'> {
  active: boolean
}

export interface OwnerAnnouncement {
  id: number
  body: string
  startsAt: string
  endsAt: string | null
  /** True while it is shown to users. */
  live: boolean
}

/** One line of the owner's audit trail. `target` is an id, never text a user wrote. */
export interface OwnerAction {
  createdAt: string
  action: string
  target: string | null
  detail: Record<string, unknown>
}

export interface OwnerApi {
  /** Most recent first. */
  listRecentActions(): Promise<OwnerAction[]>
  listAnnouncements(): Promise<OwnerAnnouncement[]>
  /** `endsAt` is null to keep it up until ending it. */
  createAnnouncement(body: string, endsAt: string | null): Promise<void>
  endAnnouncement(id: number): Promise<void>
  setFeedbackStatus(id: number, status: FeedbackStatus): Promise<void>

  /** Every boost and challenge, including retired ones. */
  listContent(): Promise<OwnerContent>
  saveBoost(input: BoostInput): Promise<void>
  setBoostActive(id: string, active: boolean): Promise<void>
  saveChallenge(input: ChallengeInput): Promise<void>
  /** Retiring stops new starts only. Running challenges and saved favorites keep working. */
  setChallengeActive(id: string, active: boolean): Promise<void>

  listReportedNotes(): Promise<ReportedNote[]>
  setNoteStatus(id: string, status: NoteStatus): Promise<void>
  deleteNote(id: string): Promise<void>

  /** Changes one switch. The database refuses unknown keys and wrong value types. */
  setSetting(key: SettingKey, value: boolean | number): Promise<void>
  aiUsage(): Promise<AiUsage>
  getInsights(): Promise<OwnerInsights>

  listAccounts(): Promise<AccountSummary[]>
  renameAccount(id: string, name: string): Promise<void>
  /** Blocks sign-in and hides the account's wall notes. Returns how many notes were hidden. */
  blockAccount(id: string): Promise<number>
  unblockAccount(id: string): Promise<void>
  /** Permanently deletes the account and its data. */
  deleteAccount(id: string): Promise<void>
  /** Clears the account's activity data while keeping the account itself. */
  clearAccountData(id: string): Promise<void>
  /** The account's own data as JSON, for the person who owns it. */
  exportAccount(id: string): Promise<unknown>
}

type Row = Record<string, unknown>

/** Codes the owner functions raise on purpose. Their messages are written for the user. */
const USER_FACING_CODES = new Set(['42501', '22023', 'P0002'])

export function createSupabaseOwnerApi(client: SupabaseClient): OwnerApi {
  async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(fn, args)
    if (error) {
      if (error.code && USER_FACING_CODES.has(error.code)) throw new UserError(error.message)
      throw new Error(error.message)
    }
    return data as T
  }

  async function admin<T>(action: string, userId: string): Promise<T> {
    const { data, error } = await client.functions.invoke('owner-admin', {
      body: { action, userId },
    })
    if (error) throw new UserError((await functionErrorMessage(error)) ?? 'Something went wrong. Try again.')
    return data as T
  }

  return {
    async listReportedNotes() {
      const rows = await call<Row[]>('owner_reported_notes')
      return rows.map((row) => ({
        id: String(row.note_id),
        body: String(row.body),
        authorName: String(row.author_name),
        createdAt: String(row.created_at),
        reportCount: Number(row.report_count),
        status: row.note_status as NoteStatus,
      }))
    },

    async setNoteStatus(id, status) {
      await call('owner_set_note_status', { p_note_id: id, p_status: status })
    },

    async deleteNote(id) {
      await call('owner_delete_note', { p_note_id: id })
    },

    async listRecentActions() {
      const rows = await call<Row[]>('owner_recent_actions')
      return rows.map((row) => ({
        createdAt: String(row.created_at),
        action: String(row.action),
        target: row.target ? String(row.target) : null,
        detail: (row.detail as Record<string, unknown>) ?? {},
      }))
    },

    async listAnnouncements() {
      const rows = await call<Row[]>('owner_announcements')
      const now = Date.now()
      return rows.map((row) => {
        const endsAt = row.ends_at ? String(row.ends_at) : null
        return {
          id: Number(row.announcement_id),
          body: String(row.body),
          startsAt: String(row.starts_at),
          endsAt,
          live: Date.parse(String(row.starts_at)) <= now && (endsAt === null || Date.parse(endsAt) > now),
        }
      })
    },

    async createAnnouncement(body, endsAt) {
      await call('owner_create_announcement', { p_body: body, p_ends_at: endsAt })
    },

    async endAnnouncement(id) {
      await call('owner_end_announcement', { p_id: id })
    },

    async setFeedbackStatus(id, status) {
      await call('owner_set_feedback_status', { p_id: id, p_status: status })
    },

    async listContent() {
      const [boosts, challenges] = await Promise.all([
        client.from('boosts').select('id, text, author, tags, active').order('id'),
        client.from('challenges').select('id, title, description, duration_days, xp_reward, active').order('id'),
      ])
      if (boosts.error) throw new Error(boosts.error.message)
      if (challenges.error) throw new Error(challenges.error.message)
      return {
        boosts: (boosts.data as Row[]).map((row) => ({
          id: String(row.id),
          text: String(row.text),
          author: String(row.author),
          tags: (row.tags as string[]) ?? [],
          active: row.active === true,
        })),
        challenges: (challenges.data as Row[]).map((row) => ({
          id: String(row.id),
          title: String(row.title),
          description: String(row.description),
          durationDays: Number(row.duration_days),
          xpReward: Number(row.xp_reward),
          active: row.active === true,
        })),
      }
    },

    async saveBoost(input) {
      await call('owner_save_boost', {
        p_id: input.id,
        p_text: input.text,
        p_author: input.author,
        p_tags: input.tags,
        p_active: input.active,
      })
    },

    async setBoostActive(id, active) {
      await call('owner_set_boost_active', { p_id: id, p_active: active })
    },

    async saveChallenge(input) {
      await call('owner_save_challenge', {
        p_id: input.id,
        p_title: input.title,
        p_description: input.description,
        p_duration_days: input.durationDays,
        p_xp_reward: input.xpReward,
        p_active: input.active,
      })
    },

    async setChallengeActive(id, active) {
      await call('owner_set_challenge_active', { p_id: id, p_active: active })
    },

    async setSetting(key, value) {
      await call('owner_set_setting', { p_key: key, p_value: value })
    },

    async aiUsage() {
      const [row] = await call<Row[]>('owner_ai_usage')
      return {
        requestsLastDay: Number(row?.requests_last_day ?? 0),
        inputTokens: Number(row?.total_input_tokens ?? 0),
        outputTokens: Number(row?.total_output_tokens ?? 0),
        estimatedUsd: Number(row?.estimated_usd ?? 0),
        globalDailyLimit: Number(row?.global_daily_limit ?? 0),
      }
    },

    async getInsights() {
      const data = await call<OwnerInsights | null>('owner_insights')
      return (
        data ?? {
          weeklyActive: [],
          challenges: [],
          wallLast30d: { notesPosted: 0, reactions: { heart: 0, strong: 0, thanks: 0 } },
          aiLast30d: [],
        }
      )
    },

    async listAccounts() {
      const rows = await call<Row[]>('owner_accounts')
      return rows.map((row) => ({
        id: String(row.account_id),
        name: String(row.account_name),
        email: row.account_email ? String(row.account_email) : null,
        joinedAt: String(row.joined_at),
        lastSignInAt: row.last_sign_in_at ? String(row.last_sign_in_at) : null,
        isBlocked: row.is_blocked === true,
        isOwnerAccount: row.is_owner_account === true,
        stepsLast7: Number(row.steps_last_7),
        xp: Number(row.account_xp),
      }))
    },

    async renameAccount(id, name) {
      await call('owner_rename_account', { p_user_id: id, p_name: name })
    },

    async blockAccount(id) {
      const result = await admin<{ notesHidden?: number }>('block', id)
      return Number(result.notesHidden ?? 0)
    },

    async unblockAccount(id) {
      await admin('unblock', id)
    },

    async deleteAccount(id) {
      await admin('delete', id)
    },

    async clearAccountData(id) {
      await call('owner_clear_account_data', { p_user_id: id })
    },

    async exportAccount(id) {
      return admin<unknown>('export', id)
    },
  }
}

const UNAVAILABLE = 'Admin tools are only available in the live app.'

export const localOwnerApi: OwnerApi = {
  async listRecentActions() {
    return []
  },
  async listAnnouncements() {
    return []
  },
  async createAnnouncement() {
    throw new UserError(UNAVAILABLE)
  },
  async endAnnouncement() {
    throw new UserError(UNAVAILABLE)
  },
  async setFeedbackStatus() {
    throw new UserError(UNAVAILABLE)
  },
  async listContent() {
    return { boosts: [], challenges: [] }
  },
  async saveBoost() {
    throw new UserError(UNAVAILABLE)
  },
  async setBoostActive() {
    throw new UserError(UNAVAILABLE)
  },
  async saveChallenge() {
    throw new UserError(UNAVAILABLE)
  },
  async setChallengeActive() {
    throw new UserError(UNAVAILABLE)
  },
  async listReportedNotes() {
    return []
  },
  async setNoteStatus() {
    throw new UserError(UNAVAILABLE)
  },
  async deleteNote() {
    throw new UserError(UNAVAILABLE)
  },
  async setSetting() {
    throw new UserError(UNAVAILABLE)
  },
  async aiUsage() {
    return { requestsLastDay: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: 0, globalDailyLimit: 0 }
  },
  async getInsights() {
    return {
      weeklyActive: [],
      challenges: [],
      wallLast30d: { notesPosted: 0, reactions: { heart: 0, strong: 0, thanks: 0 } },
      aiLast30d: [],
    }
  },
  async listAccounts() {
    return []
  },
  async renameAccount() {
    throw new UserError(UNAVAILABLE)
  },
  async blockAccount() {
    throw new UserError(UNAVAILABLE)
  },
  async unblockAccount() {
    throw new UserError(UNAVAILABLE)
  },
  async deleteAccount() {
    throw new UserError(UNAVAILABLE)
  },
  async clearAccountData() {
    throw new UserError(UNAVAILABLE)
  },
  async exportAccount() {
    throw new UserError(UNAVAILABLE)
  },
}
