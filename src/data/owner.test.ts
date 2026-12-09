import { describe, expect, it } from 'vitest'
import { UserError } from '../domain/actions'
import { createFakeSupabase, type RecordedQuery, type Reply } from '../test/fakeSupabase'
import { createSupabaseOwnerApi, localOwnerApi } from './owner'

function setup(reply: Reply | ((q: RecordedQuery) => Reply) = { data: null }) {
  const fake = createFakeSupabase(typeof reply === 'function' ? reply : () => reply)
  return { api: createSupabaseOwnerApi(fake.client), fake }
}

describe('owner API: reads', () => {
  it('maps reported notes', async () => {
    const { api, fake } = setup({
      data: [
        { note_id: 'n1', body: 'Hi', author_name: 'Asha', created_at: '2026-12-07', report_count: 2, note_status: 'visible' },
      ],
    })
    expect(await api.listReportedNotes()).toEqual([
      { id: 'n1', body: 'Hi', authorName: 'Asha', createdAt: '2026-12-07', reportCount: 2, status: 'visible' },
    ])
    expect(fake.last()).toMatchObject({ kind: 'rpc', name: 'owner_reported_notes' })
  })

  it('maps recent actions, with a missing target and detail', async () => {
    const { api } = setup({
      data: [
        { created_at: '2026-12-07', action: 'block', target: 'u1', detail: { notes_hidden: 2 } },
        { created_at: '2026-12-06', action: 'set_setting', target: null, detail: null },
      ],
    })
    const [first, second] = await api.listRecentActions()
    expect(first).toEqual({ createdAt: '2026-12-07', action: 'block', target: 'u1', detail: { notes_hidden: 2 } })
    expect(second.target).toBeNull()
    expect(second.detail).toEqual({})
  })

  it('works out which announcements are live right now', async () => {
    const past = new Date(Date.now() - 3_600_000).toISOString()
    const future = new Date(Date.now() + 3_600_000).toISOString()
    const { api } = setup({
      data: [
        { announcement_id: 1, body: 'Live, open ended', starts_at: past, ends_at: null },
        { announcement_id: 2, body: 'Live, ends later', starts_at: past, ends_at: future },
        { announcement_id: 3, body: 'Ended', starts_at: past, ends_at: past },
        { announcement_id: 4, body: 'Not started', starts_at: future, ends_at: null },
      ],
    })
    expect((await api.listAnnouncements()).map((a) => a.live)).toEqual([true, true, false, false])
  })

  it('reads boosts and challenges together', async () => {
    const { api, fake } = setup((q) =>
      q.name === 'boosts'
        ? { data: [{ id: 'b1', text: 'Go', author: 'A', tags: null, active: true }] }
        : { data: [{ id: 'c1', title: 'Read', description: 'Pages', duration_days: 14, xp_reward: 150, active: false }] },
    )
    expect(await api.listContent()).toEqual({
      boosts: [{ id: 'b1', text: 'Go', author: 'A', tags: [], active: true }],
      challenges: [{ id: 'c1', title: 'Read', description: 'Pages', durationDays: 14, xpReward: 150, active: false }],
    })
    expect(fake.queries.map((q) => q.name).sort()).toEqual(['boosts', 'challenges'])
  })

  it('fails the content read if either table fails', async () => {
    const boostsFail = setup((q) => (q.name === 'boosts' ? { error: { message: 'boosts down' } } : { data: [] }))
    await expect(boostsFail.api.listContent()).rejects.toThrow('boosts down')
    const challengesFail = setup((q) => (q.name === 'challenges' ? { error: { message: 'challenges down' } } : { data: [] }))
    await expect(challengesFail.api.listContent()).rejects.toThrow('challenges down')
  })

  it('maps AI usage, with zeros when there is no row', async () => {
    const present = setup({
      data: [{ requests_last_day: 12, total_input_tokens: 3000, total_output_tokens: 900, estimated_usd: 0.42, global_daily_limit: 200 }],
    })
    expect(await present.api.aiUsage()).toEqual({
      requestsLastDay: 12,
      inputTokens: 3000,
      outputTokens: 900,
      estimatedUsd: 0.42,
      globalDailyLimit: 200,
    })
    const empty = setup({ data: [] })
    expect(await empty.api.aiUsage()).toEqual({ requestsLastDay: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: 0, globalDailyLimit: 0 })
  })

  it('maps accounts as names and counts only', async () => {
    const { api } = setup({
      data: [
        {
          account_id: 'u1',
          account_name: 'Asha',
          joined_at: '2026-11-01',
          last_sign_in_at: '2026-12-07',
          is_blocked: true,
          is_owner_account: false,
          steps_last_7: 5,
          account_xp: 60,
          email: 'asha@example.com',
        },
        {
          account_id: 'u2',
          account_name: 'Ben',
          joined_at: '2026-11-02',
          last_sign_in_at: null,
          is_blocked: false,
          is_owner_account: true,
          steps_last_7: 0,
          account_xp: 0,
        },
      ],
    })
    const [asha, ben] = await api.listAccounts()
    expect(asha).toEqual({
      id: 'u1',
      name: 'Asha',
      joinedAt: '2026-11-01',
      lastSignInAt: '2026-12-07',
      isBlocked: true,
      isOwnerAccount: false,
      stepsLast7: 5,
      xp: 60,
    })
    expect('email' in asha).toBe(false)
    expect(ben.lastSignInAt).toBeNull()
    expect(ben.isOwnerAccount).toBe(true)
  })
})

describe('owner API: writes go through the right database function', () => {
  const cases: Array<[string, (api: ReturnType<typeof setup>['api']) => Promise<unknown>, string, Record<string, unknown>]> = [
    ['setNoteStatus', (a) => a.setNoteStatus('n1', 'hidden'), 'owner_set_note_status', { p_note_id: 'n1', p_status: 'hidden' }],
    ['deleteNote', (a) => a.deleteNote('n1'), 'owner_delete_note', { p_note_id: 'n1' }],
    ['createAnnouncement', (a) => a.createAnnouncement('Hello', '2026-12-09'), 'owner_create_announcement', { p_body: 'Hello', p_ends_at: '2026-12-09' }],
    ['endAnnouncement', (a) => a.endAnnouncement(4), 'owner_end_announcement', { p_id: 4 }],
    ['setFeedbackStatus', (a) => a.setFeedbackStatus(3, 'done'), 'owner_set_feedback_status', { p_id: 3, p_status: 'done' }],
    [
      'saveBoost',
      (a) => a.saveBoost({ id: 'b1', text: 'Go', author: 'A', tags: ['x'], active: true } as never),
      'owner_save_boost',
      { p_id: 'b1', p_text: 'Go', p_author: 'A', p_tags: ['x'], p_active: true },
    ],
    ['setBoostActive', (a) => a.setBoostActive('b1', false), 'owner_set_boost_active', { p_id: 'b1', p_active: false }],
    [
      'saveChallenge',
      (a) => a.saveChallenge({ id: 'c1', title: 'Read', description: 'Pages', durationDays: 14, xpReward: 150, active: true } as never),
      'owner_save_challenge',
      { p_id: 'c1', p_title: 'Read', p_description: 'Pages', p_duration_days: 14, p_xp_reward: 150, p_active: true },
    ],
    ['setChallengeActive', (a) => a.setChallengeActive('c1', true), 'owner_set_challenge_active', { p_id: 'c1', p_active: true }],
    ['setSetting', (a) => a.setSetting('wall_enabled', false), 'owner_set_setting', { p_key: 'wall_enabled', p_value: false }],
    ['renameAccount', (a) => a.renameAccount('u1', 'Asha K'), 'owner_rename_account', { p_user_id: 'u1', p_name: 'Asha K' }],
  ]

  for (const [label, run, rpc, args] of cases) {
    it(`${label} calls ${rpc}`, async () => {
      const { api, fake } = setup()
      await run(api)
      expect(fake.last()).toMatchObject({ kind: 'rpc', name: rpc, args })
    })
  }
})

describe('owner API: how refusals and errors reach the user', () => {
  it('shows the database message for refusals it raised on purpose', async () => {
    for (const code of ['42501', '22023', 'P0002']) {
      const { api } = setup({ error: { message: 'Only the app owner can do this.', code } })
      const failure = await api.listAccounts().catch((e: unknown) => e)
      expect(failure).toBeInstanceOf(UserError)
      expect((failure as Error).message).toBe('Only the app owner can do this.')
    }
  })

  it('does not turn other database errors into user messages', async () => {
    const { api } = setup({ error: { message: 'deadlock detected', code: '40P01' } })
    const failure = await api.deleteNote('n1').catch((e: unknown) => e)
    expect(failure).not.toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('deadlock detected')

    const noCode = setup({ error: { message: 'plain failure' } })
    const second = await noCode.api.deleteNote('n1').catch((e: unknown) => e)
    expect(second).not.toBeInstanceOf(UserError)
  })
})

describe('owner API: account actions via the owner-admin function', () => {
  it('blocks an account and reports how many notes were hidden', async () => {
    const { api, fake } = setup({ data: { ok: true, notesHidden: 3 } })
    expect(await api.blockAccount('u1')).toBe(3)
    expect(fake.last()).toMatchObject({ kind: 'invoke', name: 'owner-admin', args: { body: { action: 'block', userId: 'u1' } } })

    const none = setup({ data: { ok: true } })
    expect(await none.api.blockAccount('u1')).toBe(0)
  })

  it('unblocks, deletes and exports through the same function', async () => {
    const { api, fake } = setup({ data: { ok: true, profiles: [] } })
    await api.unblockAccount('u1')
    expect(fake.last().args).toEqual({ body: { action: 'unblock', userId: 'u1' } })
    await api.deleteAccount('u2')
    expect(fake.last().args).toEqual({ body: { action: 'delete', userId: 'u2' } })
    expect(await api.exportAccount('u3')).toEqual({ ok: true, profiles: [] })
    expect(fake.last().args).toEqual({ body: { action: 'export', userId: 'u3' } })
  })

  it('shows the message the function sent with an error response', async () => {
    const response = new Response(JSON.stringify({ error: 'Only the app owner can do this.' }), { status: 403 })
    const { api } = setup({ error: { message: 'Edge Function returned a non-2xx status code', context: response } })
    const failure = await api.blockAccount('u1').catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('Only the app owner can do this.')
  })

  it('falls back to a plain message when the error has no body', async () => {
    const { api } = setup({ error: { message: 'network' } })
    const failure = await api.deleteAccount('u1').catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('Something went wrong. Try again.')
  })
})

describe('local owner API', () => {
  it('returns empty reads', async () => {
    expect(await localOwnerApi.listRecentActions()).toEqual([])
    expect(await localOwnerApi.listAnnouncements()).toEqual([])
    expect(await localOwnerApi.listContent()).toEqual({ boosts: [], challenges: [] })
    expect(await localOwnerApi.listReportedNotes()).toEqual([])
    expect(await localOwnerApi.listAccounts()).toEqual([])
    expect(await localOwnerApi.aiUsage()).toEqual({ requestsLastDay: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: 0, globalDailyLimit: 0 })
  })

  it('refuses every write with the same plain message', async () => {
    const writes: Array<() => Promise<unknown>> = [
      () => localOwnerApi.createAnnouncement('x', null),
      () => localOwnerApi.endAnnouncement(1),
      () => localOwnerApi.setFeedbackStatus(1, 'done'),
      () => localOwnerApi.saveBoost({} as never),
      () => localOwnerApi.setBoostActive('b', true),
      () => localOwnerApi.saveChallenge({} as never),
      () => localOwnerApi.setChallengeActive('c', true),
      () => localOwnerApi.setNoteStatus('n', 'hidden'),
      () => localOwnerApi.deleteNote('n'),
      () => localOwnerApi.setSetting('wall_enabled', true),
      () => localOwnerApi.renameAccount('u', 'x'),
      () => localOwnerApi.blockAccount('u'),
      () => localOwnerApi.unblockAccount('u'),
      () => localOwnerApi.deleteAccount('u'),
      () => localOwnerApi.exportAccount('u'),
    ]
    for (const write of writes) {
      const failure = await write().catch((e: unknown) => e)
      expect(failure).toBeInstanceOf(UserError)
      expect((failure as Error).message).toBe('Admin tools are only available in the live app.')
    }
  })

  it('returns aggregate insights from owner_insights and empty defaults when null or in local mode', async () => {
    const sample = {
      weeklyActive: [{ weekStart: '2026-12-07', activeUsers: 3, stepsCompleted: 14 }],
      challenges: [{ id: 'c1', title: 'Walk 7 days', totalRuns: 4, activeRuns: 1, completedRuns: 2 }],
      wallLast30d: { notesPosted: 5, reactions: { heart: 7, strong: 2, thanks: 1 } },
      aiLast30d: [{ weekStart: '2026-12-07', requests: 9, errors: 1, estimatedUsd: 0.0042 }],
    }
    const { api, fake } = setup({ data: sample })
    expect(await api.getInsights()).toEqual(sample)
    expect(fake.last().name).toBe('owner_insights')

    const empty = setup({ data: null })
    expect(await empty.api.getInsights()).toEqual({
      weeklyActive: [],
      challenges: [],
      wallLast30d: { notesPosted: 0, reactions: { heart: 0, strong: 0, thanks: 0 } },
      aiLast30d: [],
    })

    expect(await localOwnerApi.getInsights()).toEqual({
      weeklyActive: [],
      challenges: [],
      wallLast30d: { notesPosted: 0, reactions: { heart: 0, strong: 0, thanks: 0 } },
      aiLast30d: [],
    })
  })
})
