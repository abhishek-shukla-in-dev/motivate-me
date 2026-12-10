import { describe, expect, it } from 'vitest'
import { UserError } from '../domain/actions'
import { callArgs, createFakeSupabase, hasCall, pagedResponder, type RecordedQuery, type Reply } from '../test/fakeSupabase'
import { createSupabaseRepo, PAGE_SIZE } from './supabaseRepo'
import { DEFAULT_SETTINGS } from './types'

const USER = 'user-1'

function setup(reply: Reply | ((q: RecordedQuery) => Reply) = { data: null }) {
  const fake = createFakeSupabase(typeof reply === 'function' ? reply : () => reply)
  return { repo: createSupabaseRepo(fake.client, USER), fake }
}

const profileRow = {
  id: USER,
  display_name: 'Asha',
  timezone: 'Asia/Kolkata',
  xp: 40,
  created_at: '2026-12-01T00:00:00Z',
  onboarded_at: null,
}

const stepRow = {
  id: 's1',
  goal_id: 'g1',
  text: 'Open the doc',
  scheduled_for: '2026-12-07',
  completed_at: null,
  repeating_id: null,
}

describe('supabaseRepo: how errors are handled', () => {
  it('throws the database message when a query fails', async () => {
    const { repo } = setup({ error: { message: 'boom' } })
    await expect(repo.addXp(5)).rejects.toThrow('boom')
    await expect(repo.listGoals()).rejects.toThrow('boom')
  })

  it('ignores only the unique-violation code on idempotent writes', async () => {
    const duplicate = setup({ error: { message: 'dup', code: '23505' } })
    await expect(duplicate.repo.awardBadge('first_step')).resolves.toBeUndefined()
    await expect(duplicate.repo.completeOnboarding()).resolves.toBeUndefined()
    await expect(duplicate.repo.checkIn('e1', 1, '2026-12-07')).resolves.toBeUndefined()
    await expect(
      duplicate.repo.addRepeatedStep(
        { id: 'r1', goalId: 'g1', text: 't', daysOfWeek: [1, 2, 3, 4, 5, 6, 7], createdAt: '' },
        '2026-12-07',
      ),
    ).resolves.toBeUndefined()

    const other = setup({ error: { message: 'nope', code: '42501' } })
    await expect(other.repo.awardBadge('first_step')).rejects.toThrow('nope')
    await expect(other.repo.checkIn('e1', 1, '2026-12-07')).rejects.toThrow('nope')
  })
})

describe('supabaseRepo: settings and profile', () => {
  it('reads settings and falls back to defaults for missing keys', async () => {
    const { repo, fake } = setup({
      data: [
        { key: 'wall_enabled', value: false },
        { key: 'ai_daily_global_limit', value: 50 },
      ],
    })
    expect(await repo.getSettings()).toEqual({ wallEnabled: false, stepIdeasEnabled: true, aiDailyGlobalLimit: 50 })
    expect(fake.last().name).toBe('app_settings')

    const empty = setup({ data: [] })
    expect(await empty.repo.getSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('reads settings that are switched on and off explicitly', async () => {
    const { repo } = setup({ data: [{ key: 'step_ideas_enabled', value: false }, { key: 'wall_enabled', value: true }] })
    const settings = await repo.getSettings()
    expect(settings.stepIdeasEnabled).toBe(false)
    expect(settings.wallEnabled).toBe(true)
    expect(settings.aiDailyGlobalLimit).toBe(DEFAULT_SETTINGS.aiDailyGlobalLimit)
  })

  it('maps the profile row and asks only for its own id', async () => {
    const { repo, fake } = setup({ data: profileRow })
    expect(await repo.getProfile()).toEqual({
      id: USER,
      displayName: 'Asha',
      timezone: 'Asia/Kolkata',
      xp: 40,
      createdAt: '2026-12-01T00:00:00Z',
      onboardedAt: null,
      boostThemes: [],
    })
    expect(fake.last().name).toBe('profiles')
    expect(hasCall(fake.last(), 'eq', ['id', USER])).toBe(true)
  })

  it('maps the boost themes a person chose', async () => {
    const { repo } = setup({ data: { ...profileRow, boost_themes: ['focus', 'habits'] } })
    expect((await repo.getProfile()).boostThemes).toEqual(['focus', 'habits'])
  })

  it('saves boost themes through the profile and nothing else', async () => {
    const { repo, fake } = setup({ data: profileRow })
    await repo.updateProfile({ boostThemes: ['focus'] })
    expect(callArgs(fake.last(), 'update')).toEqual([{ boost_themes: ['focus'] }])
    await repo.updateProfile({ boostThemes: [] })
    expect(callArgs(fake.last(), 'update')).toEqual([{ boost_themes: [] }])
  })

  it('maps a profile that finished onboarding', async () => {
    const { repo } = setup({ data: { ...profileRow, onboarded_at: '2026-12-02T00:00:00Z' } })
    expect((await repo.getProfile()).onboardedAt).toBe('2026-12-02T00:00:00Z')
  })

  it('marks onboarding done once, only while it is still unset', async () => {
    const { repo, fake } = setup()
    await repo.completeOnboarding()
    const query = fake.last()
    const [patch] = callArgs(query, 'update') as [{ onboarded_at: string }]
    expect(Number.isNaN(Date.parse(patch.onboarded_at))).toBe(false)
    expect(hasCall(query, 'eq', ['id', USER])).toBe(true)
    expect(hasCall(query, 'is', ['onboarded_at', null])).toBe(true)
  })

  it('updates only the profile fields that were given', async () => {
    const { repo, fake } = setup({ data: profileRow })
    await repo.updateProfile({ displayName: 'Ben' })
    expect(callArgs(fake.last(), 'update')).toEqual([{ display_name: 'Ben' }])

    await repo.updateProfile({ timezone: 'UTC' })
    expect(callArgs(fake.last(), 'update')).toEqual([{ timezone: 'UTC' }])

    await repo.updateProfile({ displayName: 'Cy', timezone: 'UTC' })
    expect(callArgs(fake.last(), 'update')).toEqual([{ display_name: 'Cy', timezone: 'UTC' }])
    expect(hasCall(fake.last(), 'eq', ['id', USER])).toBe(true)
  })

  it('adds XP through the database function, never by writing the profile', async () => {
    const { repo, fake } = setup()
    await repo.addXp(10)
    expect(fake.last()).toMatchObject({ kind: 'rpc', name: 'add_xp', args: { p_amount: 10 } })
  })
})

describe('supabaseRepo: boosts and favorites', () => {
  it('lists only active boosts and defaults missing tags', async () => {
    const { repo, fake } = setup({ data: [{ id: 'b1', text: 'Go', author: 'A', tags: null }, { id: 'b2', text: 'Be', author: 'B', tags: ['x'] }] })
    expect(await repo.listBoosts()).toEqual([
      { id: 'b1', text: 'Go', author: 'A', tags: [] },
      { id: 'b2', text: 'Be', author: 'B', tags: ['x'] },
    ])
    expect(hasCall(fake.last(), 'eq', ['active', true])).toBe(true)
  })

  it('lists favorite ids for the user', async () => {
    const { repo, fake } = setup({ data: [{ boost_id: 'b1' }, { boost_id: 'b2' }] })
    expect(await repo.listFavoriteIds()).toEqual(['b1', 'b2'])
    expect(hasCall(fake.last(), 'eq', ['user_id', USER])).toBe(true)
  })

  it('removes a favorite that exists and reports it is no longer one', async () => {
    const { repo, fake } = setup((q) => (q.calls.some(([m]) => m === 'delete') ? { data: null } : { data: [{ boost_id: 'b1' }] }))
    expect(await repo.toggleFavorite('b1')).toBe(false)
    expect(callArgs(fake.last(), 'delete')).toEqual([])
    expect(hasCall(fake.last(), 'eq', ['boost_id', 'b1'])).toBe(true)
  })

  it('adds a favorite that does not exist yet, and tolerates a double tap', async () => {
    const { repo, fake } = setup({ data: [] })
    expect(await repo.toggleFavorite('b1')).toBe(true)
    expect(callArgs(fake.last(), 'insert')).toEqual([{ user_id: USER, boost_id: 'b1' }])

    const raced = setup((q) => (q.calls.some(([m]) => m === 'insert') ? { error: { message: 'dup', code: '23505' } } : { data: [] }))
    expect(await raced.repo.toggleFavorite('b1')).toBe(true)
  })

  it('lists and toggles favorite wall notes', async () => {
    const listed = setup({ data: [{ note_id: 'n1' }, { note_id: 'n2' }] })
    expect(await listed.repo.listFavoriteNoteIds()).toEqual(['n1', 'n2'])
    expect(hasCall(listed.fake.last(), 'eq', ['user_id', USER])).toBe(true)

    const removed = setup((q) => (q.calls.some(([m]) => m === 'delete') ? { data: null } : { data: [{ note_id: 'n1' }] }))
    expect(await removed.repo.toggleFavoriteNote('n1')).toBe(false)
    expect(hasCall(removed.fake.last(), 'eq', ['note_id', 'n1'])).toBe(true)

    const added = setup({ data: [] })
    expect(await added.repo.toggleFavoriteNote('n1')).toBe(true)
    expect(callArgs(added.fake.last(), 'insert')).toEqual([{ user_id: USER, note_id: 'n1' }])
  })

  it('reads the day offset, with zero when there is no row yet', async () => {
    const present = setup({ data: { offset_count: 2 } })
    expect(await present.repo.getBoostOffset('2026-12-07')).toBe(2)
    expect(hasCall(present.fake.last(), 'eq', ['day_key', '2026-12-07'])).toBe(true)

    const absent = setup({ data: null })
    expect(await absent.repo.getBoostOffset('2026-12-07')).toBe(0)
  })

  it('bumps the offset by one and saves it for the user and day', async () => {
    const { repo, fake } = setup((q) => (q.calls.some(([m]) => m === 'upsert') ? { data: null } : { data: { offset_count: 2 } }))
    expect(await repo.bumpBoostOffset('2026-12-07')).toBe(3)
    expect(callArgs(fake.last(), 'upsert')).toEqual([{ user_id: USER, day_key: '2026-12-07', offset_count: 3 }])
  })
})

describe('supabaseRepo: goals', () => {
  const goalRow = { id: 'g1', title: 'Write', archived: false, created_at: '2026-12-01' }

  it('lists active and archived goals separately for the user', async () => {
    const active = setup({ data: [goalRow] })
    expect(await active.repo.listGoals()).toEqual([
      { id: 'g1', title: 'Write', archived: false, createdAt: '2026-12-01', targetDay: null, completedAt: null },
    ])
    expect(hasCall(active.fake.last(), 'eq', ['archived', false])).toBe(true)
    expect(hasCall(active.fake.last(), 'eq', ['user_id', USER])).toBe(true)

    const archived = setup({ data: [{ ...goalRow, archived: true }] })
    expect((await archived.repo.listArchivedGoals())[0].archived).toBe(true)
    expect(hasCall(archived.fake.last(), 'eq', ['archived', true])).toBe(true)
  })

  it('creates a goal for the user', async () => {
    const { repo, fake } = setup({ data: goalRow })
    expect((await repo.createGoal('Write')).id).toBe('g1')
    expect(callArgs(fake.last(), 'insert')).toEqual([{ user_id: USER, title: 'Write' }])
  })

  it('renames, archives and restores only the user\'s own goal', async () => {
    const { repo, fake } = setup()
    await repo.renameGoal('g1', 'New')
    expect(callArgs(fake.last(), 'update')).toEqual([{ title: 'New' }])
    await repo.archiveGoal('g1')
    expect(callArgs(fake.last(), 'update')).toEqual([{ archived: true }])
    await repo.restoreGoal('g1')
    expect(callArgs(fake.last(), 'update')).toEqual([{ archived: false, completed_at: null }])
    for (const query of fake.queries) {
      expect(hasCall(query, 'eq', ['id', 'g1'])).toBe(true)
      expect(hasCall(query, 'eq', ['user_id', USER])).toBe(true)
    }
  })
})

describe('supabaseRepo: goal target days and completion', () => {
  const goalRow = { id: 'g1', title: 'Write', archived: true, created_at: '2026-12-01' }

  it('reads the target day and the finished time', async () => {
    const { repo } = setup({
      data: [{ ...goalRow, target_day: '2026-12-31', completed_at: '2026-12-07T09:00:00Z' }],
    })
    const [goal] = await repo.listArchivedGoals()
    expect(goal.targetDay).toBe('2026-12-31')
    expect(goal.completedAt).toBe('2026-12-07T09:00:00Z')
  })

  it('sets and clears the target day on the person\'s own goal', async () => {
    const { repo, fake } = setup()
    await repo.setGoalTarget('g1', '2026-12-31')
    expect(callArgs(fake.last(), 'update')).toEqual([{ target_day: '2026-12-31' }])
    await repo.setGoalTarget('g1', null)
    expect(callArgs(fake.last(), 'update')).toEqual([{ target_day: null }])
    for (const query of fake.queries) {
      expect(hasCall(query, 'eq', ['id', 'g1'])).toBe(true)
      expect(hasCall(query, 'eq', ['user_id', USER])).toBe(true)
    }
  })

  it('marks a goal done and archived, only if it was not done already', async () => {
    const { repo, fake } = setup()
    await repo.completeGoal('g1')
    const [values] = callArgs(fake.last(), 'update') as [{ archived: boolean; completed_at: string }]
    expect(values.archived).toBe(true)
    expect(Number.isNaN(Date.parse(values.completed_at))).toBe(false)
    expect(hasCall(fake.last(), 'is', ['completed_at', null])).toBe(true)
    expect(hasCall(fake.last(), 'eq', ['id', 'g1'])).toBe(true)
    expect(hasCall(fake.last(), 'eq', ['user_id', USER])).toBe(true)
  })
})

describe('supabaseRepo: steps', () => {
  it('maps steps, including the finished and repeating fields', async () => {
    const { repo } = setup({
      data: [stepRow, { ...stepRow, id: 's2', completed_at: '2026-12-07T09:00:00Z', repeating_id: 'r1' }],
    })
    const [open, done] = await repo.listSteps()
    expect(open).toEqual({ id: 's1', goalId: 'g1', text: 'Open the doc', scheduledFor: '2026-12-07', completedAt: null, repeatingId: null })
    expect(done.completedAt).toBe('2026-12-07T09:00:00Z')
    expect(done.repeatingId).toBe('r1')
  })

  it('adds a step for a goal and day', async () => {
    const { repo, fake } = setup({ data: stepRow })
    await repo.addStep('g1', 'Open the doc', '2026-12-07')
    expect(callArgs(fake.last(), 'insert')).toEqual([
      { user_id: USER, goal_id: 'g1', text: 'Open the doc', scheduled_for: '2026-12-07' },
    ])
  })

  it('only changes steps that are not finished yet', async () => {
    const { repo, fake } = setup()
    await repo.completeStep('s1')
    const [done] = callArgs(fake.queries[0], 'update') as [{ completed_at: string }]
    expect(Number.isNaN(Date.parse(done.completed_at))).toBe(false)

    await repo.updateStepText('s1', 'Edited')
    expect(callArgs(fake.last(), 'update')).toEqual([{ text: 'Edited' }])
    await repo.moveStep('s1', '2026-12-08')
    expect(callArgs(fake.last(), 'update')).toEqual([{ scheduled_for: '2026-12-08' }])
    await repo.deleteStep('s1')
    expect(callArgs(fake.last(), 'delete')).toEqual([])

    for (const query of fake.queries) {
      expect(hasCall(query, 'is', ['completed_at', null])).toBe(true)
      expect(hasCall(query, 'eq', ['id', 's1'])).toBe(true)
      expect(hasCall(query, 'eq', ['user_id', USER])).toBe(true)
    }
  })

  it('lists, creates and deletes repeating steps', async () => {
    const row = { id: 'r1', goal_id: 'g1', text: 'Stretch', days_of_week: [1, 3, 5], created_at: '2026-12-01' }
    const list = setup({ data: [row] })
    expect(await list.repo.listRepeatingSteps()).toEqual([
      { id: 'r1', goalId: 'g1', text: 'Stretch', daysOfWeek: [1, 3, 5], createdAt: '2026-12-01' },
    ])

    const create = setup({ data: row })
    expect((await create.repo.createRepeatingStep('g1', 'Stretch', [1, 3, 5])).daysOfWeek).toEqual([1, 3, 5])
    expect(callArgs(create.fake.last(), 'insert')).toEqual([
      { user_id: USER, goal_id: 'g1', text: 'Stretch', days_of_week: [1, 3, 5] },
    ])

    const remove = setup()
    await remove.repo.deleteRepeatingStep('r1')
    expect(hasCall(remove.fake.last(), 'eq', ['id', 'r1'])).toBe(true)
    expect(hasCall(remove.fake.last(), 'eq', ['user_id', USER])).toBe(true)
  })

  it('adds the day\'s copy of a repeating step with its template id', async () => {
    const { repo, fake } = setup()
    await repo.addRepeatedStep(
      { id: 'r1', goalId: 'g1', text: 'Stretch', daysOfWeek: [1, 2, 3, 4, 5, 6, 7], createdAt: '' },
      '2026-12-07',
    )
    expect(callArgs(fake.last(), 'insert')).toEqual([
      { user_id: USER, goal_id: 'g1', text: 'Stretch', scheduled_for: '2026-12-07', repeating_id: 'r1' },
    ])
  })
})

describe('supabaseRepo: challenges', () => {
  const enrollmentRow = {
    id: 'e1',
    challenge_id: 'read-10',
    start_day: '2026-12-07',
    status: 'active',
    duration_days: 7,
    xp_reward: 100,
  }

  it('lists active challenges', async () => {
    const { repo, fake } = setup({
      data: [{ id: 'read-10', title: 'Read', description: 'Pages', duration_days: 7, xp_reward: 100 }],
    })
    expect(await repo.listChallenges()).toEqual([
      { id: 'read-10', title: 'Read', description: 'Pages', durationDays: 7, xpReward: 100 },
    ])
    expect(hasCall(fake.last(), 'eq', ['active', true])).toBe(true)
  })

  it('lists enrollments and check-ins, keeping a note only when there is one', async () => {
    const enrollments = setup({ data: [enrollmentRow] })
    expect(await enrollments.repo.listEnrollments()).toEqual([
      { id: 'e1', challengeId: 'read-10', startDay: '2026-12-07', status: 'active', durationDays: 7, xpReward: 100 },
    ])

    const checkins = setup({
      data: [
        { enrollment_id: 'e1', day_number: 1, day_key: '2026-12-07', note: 'Felt good' },
        { enrollment_id: 'e1', day_number: 2, day_key: '2026-12-08', note: '' },
        { enrollment_id: 'e1', day_number: 3, day_key: '2026-12-09', note: null },
      ],
    })
    const [withNote, emptyNote, noNote] = await checkins.repo.listCheckins()
    expect(withNote.note).toBe('Felt good')
    expect('note' in emptyNote).toBe(false)
    expect('note' in noNote).toBe(false)
  })

  it('enrolls with the terms the person saw', async () => {
    const { repo, fake } = setup({ data: enrollmentRow })
    const enrollment = await repo.enroll('read-10', '2026-12-07', { durationDays: 7, xpReward: 100 })
    expect(enrollment.id).toBe('e1')
    expect(callArgs(fake.last(), 'insert')).toEqual([
      { user_id: USER, challenge_id: 'read-10', start_day: '2026-12-07', duration_days: 7, xp_reward: 100 },
    ])
  })

  it('shows the database message for refusals it raised on purpose, and hides other errors', async () => {
    for (const code of ['P0001', 'P0002']) {
      const { repo } = setup({ error: { message: 'You can be in 3 challenges at a time.', code } })
      const failure = await repo.enroll('read-10', '2026-12-07', { durationDays: 7, xpReward: 100 }).catch((e: unknown) => e)
      expect(failure).toBeInstanceOf(UserError)
      expect((failure as Error).message).toBe('You can be in 3 challenges at a time.')
    }
    const { repo } = setup({ error: { message: 'connection reset', code: '08006' } })
    const failure = await repo.enroll('read-10', '2026-12-07', { durationDays: 7, xpReward: 100 }).catch((e: unknown) => e)
    expect(failure).not.toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('connection reset')
  })

  it('sets an enrollment status for the user\'s own row', async () => {
    const { repo, fake } = setup()
    await repo.setEnrollmentStatus('e1', 'completed')
    expect(callArgs(fake.last(), 'update')).toEqual([{ status: 'completed' }])
    expect(hasCall(fake.last(), 'eq', ['user_id', USER])).toBe(true)
  })

  it('records a check-in with its note, or null when there is none', async () => {
    const { repo, fake } = setup()
    await repo.checkIn('e1', 2, '2026-12-08', 'Good day')
    expect(callArgs(fake.last(), 'insert')).toEqual([
      { user_id: USER, enrollment_id: 'e1', day_number: 2, day_key: '2026-12-08', note: 'Good day' },
    ])
    await repo.checkIn('e1', 3, '2026-12-09')
    expect((callArgs(fake.last(), 'insert') as [{ note: unknown }])[0].note).toBeNull()
  })
})

describe('supabaseRepo: badges', () => {
  it('lists and awards badges', async () => {
    const list = setup({ data: [{ badge_key: 'first_step', earned_at: '2026-12-07' }] })
    expect(await list.repo.listBadges()).toEqual([{ key: 'first_step', earnedAt: '2026-12-07' }])

    const award = setup()
    await award.repo.awardBadge('streak_3')
    expect(callArgs(award.fake.last(), 'insert')).toEqual([{ user_id: USER, badge_key: 'streak_3' }])
  })
})

describe('supabaseRepo: wall', () => {
  it('lists notes from the public view, newest first, without author ids', async () => {
    const { repo, fake } = setup({
      data: [{ id: 'n1', body: 'Keep going', created_at: '2026-12-07', report_count: null, user_id: 'secret' }],
    })
    const [note] = await repo.listCheerNotes()
    expect(note).toEqual({
      id: 'n1',
      body: 'Keep going',
      createdAt: '2026-12-07',
      reportCount: 0,
      reactions: { heart: 0, strong: 0, thanks: 0 },
    })
    expect('userId' in note).toBe(false)
    expect(fake.last().name).toBe('public_cheer_notes')
    expect(callArgs(fake.last(), 'order')).toEqual(['created_at', { ascending: false }])
    expect(callArgs(fake.last(), 'limit')).toEqual([100])
  })

  it('reads the reaction counts from the wall view', async () => {
    const { repo } = setup({
      data: [{ id: 'n1', body: 'Hi', created_at: '2026-12-07', report_count: 0, heart_count: 4, strong_count: 2, thanks_count: 1 }],
    })
    expect((await repo.listCheerNotes())[0].reactions).toEqual({ heart: 4, strong: 2, thanks: 1 })
  })

  it('toggles a reaction through the database function and says whether it is now on', async () => {
    const on = setup({ data: true })
    expect(await on.repo.toggleReaction('n1', 'heart')).toBe(true)
    expect(on.fake.last()).toMatchObject({
      kind: 'rpc',
      name: 'toggle_note_reaction',
      args: { p_note_id: 'n1', p_kind: 'heart' },
    })
    const off = setup({ data: false })
    expect(await off.repo.toggleReaction('n1', 'heart')).toBe(false)
  })

  it('shows the database\'s own refusals for reactions as they are, and hides other failures', async () => {
    for (const code of ['P0001', 'P0002']) {
      const { repo } = setup({ error: { message: 'That note is not available.', code } })
      const failure = await repo.toggleReaction('n1', 'heart').catch((e: unknown) => e)
      expect(failure).toBeInstanceOf(UserError)
      expect((failure as Error).message).toBe('That note is not available.')
    }
    const other = setup({ error: { message: 'timeout', code: '57014' } })
    expect(await other.repo.toggleReaction('n1', 'heart').catch((e: unknown) => e)).not.toBeInstanceOf(UserError)
  })

  it('reads only the person\'s own reactions on the notes shown', async () => {
    const { repo, fake } = setup({ data: [{ note_id: 'n1', kind: 'heart' }, { note_id: 'n2', kind: 'thanks' }] })
    expect(await repo.listMyReactions(['n1', 'n2'])).toEqual([
      { noteId: 'n1', kind: 'heart' },
      { noteId: 'n2', kind: 'thanks' },
    ])
    expect(fake.last().name).toBe('note_reactions')
    expect(hasCall(fake.last(), 'eq', ['user_id', USER])).toBe(true)
    expect(hasCall(fake.last(), 'in', ['note_id', ['n1', 'n2']])).toBe(true)
  })

  it('asks nothing when there are no notes to look up', async () => {
    const { repo, fake } = setup({ data: [] })
    expect(await repo.listMyReactions([])).toEqual([])
    expect(fake.queries).toHaveLength(0)
  })

  it('counts the user\'s notes, for a day or in total', async () => {
    const day = setup({ count: 2 })
    expect(await day.repo.countMyNotes('2026-12-07')).toBe(2)
    expect(hasCall(day.fake.last(), 'eq', ['day_key', '2026-12-07'])).toBe(true)

    const total = setup({ count: null })
    expect(await total.repo.countMyNotes()).toBe(0)
    expect(total.fake.last().calls.some(([m, a]) => m === 'eq' && a[0] === 'day_key')).toBe(false)

    const failing = setup({ error: { message: 'bad' } })
    await expect(failing.repo.countMyNotes()).rejects.toThrow('bad')
  })

  it('posts a note and shows the word-filter and daily-limit messages as they are', async () => {
    const ok = setup({ data: { id: 'n1', body: 'Hi', created_at: '2026-12-07' } })
    expect((await ok.repo.postNote('Hi', '2026-12-07')).id).toBe('n1')
    expect(callArgs(ok.fake.last(), 'insert')).toEqual([{ user_id: USER, body: 'Hi', day_key: '2026-12-07' }])

    for (const code of ['P0001', 'P0002']) {
      const { repo } = setup({ error: { message: 'Be kind.', code } })
      expect(await repo.postNote('x', '2026-12-07').catch((e: unknown) => e)).toBeInstanceOf(UserError)
    }
    const other = setup({ error: { message: 'timeout', code: '57014' } })
    const failure = await other.repo.postNote('x', '2026-12-07').catch((e: unknown) => e)
    expect(failure).not.toBeInstanceOf(UserError)
  })

  it('reports a note through the database function', async () => {
    const { repo, fake } = setup()
    await repo.reportNote('n1')
    expect(fake.last()).toMatchObject({ kind: 'rpc', name: 'report_cheer_note', args: { p_note_id: 'n1' } })
  })
})

describe('supabaseRepo: account, feedback and admin reads', () => {
  it('never lets an analytics failure reach the user', async () => {
    const throwing = createFakeSupabase(() => {
      throw new Error('network down')
    })
    const repo = createSupabaseRepo(throwing.client, USER)
    await expect(repo.trackEvent('opened')).resolves.toBeUndefined()

    const { repo: working, fake } = setup()
    await working.trackEvent('opened', { page: 'today' })
    expect(callArgs(fake.last(), 'insert')).toEqual([{ user_id: USER, name: 'opened', props: { page: 'today' } }])
    await working.trackEvent('opened')
    expect((callArgs(fake.last(), 'insert') as [{ props: unknown }])[0].props).toEqual({})
  })

  it('deletes the account through the database function', async () => {
    const { repo, fake } = setup()
    await repo.deleteAccount()
    expect(fake.last()).toMatchObject({ kind: 'rpc', name: 'delete_my_account' })
  })

  it('sends feedback with the page it came from', async () => {
    const { repo, fake } = setup()
    await repo.sendFeedback('Love it', 'today')
    expect(callArgs(fake.last(), 'insert')).toEqual([{ user_id: USER, body: 'Love it', page: 'today' }])
  })

  it('treats only an exact true as being the owner', async () => {
    expect(await setup({ data: true }).repo.isOwner()).toBe(true)
    expect(await setup({ data: false }).repo.isOwner()).toBe(false)
    expect(await setup({ data: 'yes' }).repo.isOwner()).toBe(false)
    expect(await setup({ data: null }).repo.isOwner()).toBe(false)
  })

  it('maps friends activity as counts only', async () => {
    const { repo, fake } = setup({
      data: [
        { display_name: 'Asha', last_active_day: '2026-12-07', steps_last_7: 4, days_active_last_7: 3, xp: 70 },
        { display_name: 'Ben', last_active_day: null, steps_last_7: 0, days_active_last_7: 0, xp: 0 },
      ],
    })
    expect(await repo.listFriendsActivity()).toEqual([
      { displayName: 'Asha', lastActiveDay: '2026-12-07', stepsLast7: 4, daysActiveLast7: 3, xp: 70 },
      { displayName: 'Ben', lastActiveDay: null, stepsLast7: 0, daysActiveLast7: 0, xp: 0 },
    ])
    expect(fake.last().name).toBe('friends_activity')
  })

  it('maps feedback for the owner', async () => {
    const { repo, fake } = setup({
      data: [
        { feedback_id: 3, created_at: '2026-12-07', display_name: 'Asha', page: 'today', body: 'Hi', feedback_status: 'new' },
        { feedback_id: 4, created_at: '2026-12-06', display_name: 'Ben', page: null, body: 'Yo', feedback_status: 'done' },
      ],
    })
    const [first, second] = await repo.listFeedback()
    expect(first).toEqual({ id: 3, createdAt: '2026-12-07', displayName: 'Asha', page: 'today', body: 'Hi', status: 'new' })
    expect(second.page).toBeNull()
    expect(fake.last().name).toBe('owner_feedback')
  })

  it('lists live announcements, with and without an end time', async () => {
    const { repo, fake } = setup({
      data: [
        { id: 1, body: 'Maintenance', ends_at: '2026-12-08T00:00:00Z' },
        { id: 2, body: 'Hello', ends_at: null },
      ],
    })
    expect(await repo.listLiveAnnouncements()).toEqual([
      { id: 1, body: 'Maintenance', endsAt: '2026-12-08T00:00:00Z' },
      { id: 2, body: 'Hello', endsAt: null },
    ])
    expect(fake.last().name).toBe('announcements')
  })

  it('exposes the owner API', () => {
    const { repo } = setup()
    expect(typeof repo.owner.listAccounts).toBe('function')
  })
})

describe('supabaseRepo: lists that can outgrow one response', () => {
  const manySteps = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ ...stepRow, id: `s${i}`, text: `Step ${i}` }))
  const manyCheckins = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      enrollment_id: 'e1',
      day_number: i + 1,
      day_key: '2026-12-07',
      note: null,
    }))
  const manyEnrollments = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `e${i}`,
      challenge_id: 'read-10',
      start_day: '2026-12-01',
      status: 'ended',
      duration_days: 7,
      xp_reward: 100,
    }))

  it('reads the page size the API allows', () => {
    expect(PAGE_SIZE).toBe(1000)
  })

  it('returns every step when there are more than one response can hold', async () => {
    const { repo, fake } = setup(pagedResponder(manySteps(2500)))
    const steps = await repo.listSteps()

    expect(steps).toHaveLength(2500)
    expect(steps[0].text).toBe('Step 0')
    expect(steps[2499].text).toBe('Step 2499')
    expect(new Set(steps.map((s) => s.id)).size).toBe(2500)
    expect(fake.queries.map((q) => callArgs(q, 'range'))).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('orders every page by a unique key so pages never overlap or skip a row', async () => {
    const { repo, fake } = setup(pagedResponder(manySteps(1200)))
    await repo.listSteps()
    for (const query of fake.queries) {
      expect(hasCall(query, 'order', ['created_at'])).toBe(true)
      expect(hasCall(query, 'order', ['id'])).toBe(true)
      expect(hasCall(query, 'eq', ['user_id', USER])).toBe(true)
    }
  })

  it('asks once when everything fits in one response', async () => {
    const { repo, fake } = setup(pagedResponder(manySteps(40)))
    expect(await repo.listSteps()).toHaveLength(40)
    expect(fake.queries).toHaveLength(1)
  })

  it('asks once more after an exactly full page, and stops when that comes back empty', async () => {
    const { repo, fake } = setup(pagedResponder(manySteps(1000)))
    expect(await repo.listSteps()).toHaveLength(1000)
    expect(fake.queries).toHaveLength(2)
  })

  it('returns nothing, without error, when there are no rows', async () => {
    const empty = setup({ data: null })
    expect(await empty.repo.listSteps()).toEqual([])
    expect(await empty.repo.listCheckins()).toEqual([])
    expect(await empty.repo.listEnrollments()).toEqual([])
  })

  it('returns every check-in and every challenge run past one response', async () => {
    const checkins = setup(pagedResponder(manyCheckins(1300)))
    expect(await checkins.repo.listCheckins()).toHaveLength(1300)
    expect(checkins.fake.queries).toHaveLength(2)

    const runs = setup(pagedResponder(manyEnrollments(1001)))
    expect(await runs.repo.listEnrollments()).toHaveLength(1001)
  })

  it('stops with the database message when a later page fails', async () => {
    let calls = 0
    const { repo } = setup((query) => {
      calls += 1
      return calls === 1 ? pagedResponder(manySteps(1000))(query) : { error: { message: 'timeout' } }
    })
    await expect(repo.listSteps()).rejects.toThrow('timeout')
  })
})

describe('supabaseRepo: accountability buddy', () => {
  it('maps getMyBuddy rows and returns null when unpaired', async () => {
    const unpaired = setup({ data: [] })
    expect(await unpaired.repo.getMyBuddy('2026-12-09')).toBeNull()

    const paired = setup({
      data: [
        {
          buddy_name: 'Sam',
          done_today: true,
          active_days_last_7: 5,
          cheered_by_me_today: false,
          cheered_me_today: true,
          paired_at: '2026-12-01T00:00:00Z',
        },
      ],
    })
    expect(await paired.repo.getMyBuddy('2026-12-09')).toEqual({
      buddyName: 'Sam',
      doneToday: true,
      activeDaysLast7: 5,
      cheeredByMeToday: false,
      cheeredMeToday: true,
      pairedAt: '2026-12-01T00:00:00Z',
    })
    expect(paired.fake.last().args).toEqual({ p_today: '2026-12-09' })
  })

  it('creates an invite, accepts a code, sends a cheer, and unpairs; turns P0001/P0002 into UserError', async () => {
    const inv = setup({ data: [{ code: 'ABCD1234', expires_at: '2026-12-11T00:00:00Z' }] })
    expect(await inv.repo.createBuddyInvite()).toEqual({ code: 'ABCD1234', expiresAt: '2026-12-11T00:00:00Z' })

    const emptyInv = setup({ data: [] })
    await expect(emptyInv.repo.createBuddyInvite()).rejects.toThrow('Could not create an invite code.')

    const ok = setup({ data: null })
    await ok.repo.acceptBuddyInvite('ABCD1234')
    expect(ok.fake.last().args).toEqual({ p_code: 'ABCD1234' })
    await ok.repo.sendBuddyCheer('2026-12-09')
    expect(ok.fake.last().args).toEqual({ p_today: '2026-12-09' })
    await ok.repo.unpairBuddy()
    expect(ok.fake.last().name).toBe('unpair_buddy')

    const userErr = setup({ error: { message: 'Invalid code', code: 'P0001' } })
    await expect(userErr.repo.createBuddyInvite()).rejects.toBeInstanceOf(UserError)
    await expect(userErr.repo.acceptBuddyInvite('BAD')).rejects.toBeInstanceOf(UserError)
    await expect(userErr.repo.sendBuddyCheer('2026-12-09')).rejects.toBeInstanceOf(UserError)
    await expect(userErr.repo.unpairBuddy()).rejects.toBeInstanceOf(UserError)

    const sysErr = setup({ error: { message: 'boom', code: '42501' } })
    await expect(sysErr.repo.createBuddyInvite()).rejects.toThrow('boom')
    await expect(sysErr.repo.acceptBuddyInvite('BAD')).rejects.toThrow('boom')
    await expect(sysErr.repo.sendBuddyCheer('2026-12-09')).rejects.toThrow('boom')
    await expect(sysErr.repo.unpairBuddy()).rejects.toThrow('boom')
  })
})

describe('supabaseRepo: notifications', () => {
  const notifRow = {
    id: 'n1',
    kind: 'step_completed',
    title: 'Step completed (+10 XP)',
    body: 'Drink water',
    href: '/',
    read_at: null,
    created_at: '2026-12-10T10:00:00Z',
  }

  it('lists, adds, marks read, marks all read, and clears notifications', async () => {
    const listed = setup({
      data: [notifRow, { ...notifRow, id: 'n2', body: null, href: null, read_at: '2026-12-10T11:00:00Z' }],
    })
    expect(await listed.repo.listNotifications(25)).toEqual([
      {
        id: 'n1',
        kind: 'step_completed',
        title: 'Step completed (+10 XP)',
        body: 'Drink water',
        href: '/',
        readAt: null,
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n2',
        kind: 'step_completed',
        title: 'Step completed (+10 XP)',
        body: null,
        href: null,
        readAt: '2026-12-10T11:00:00Z',
        createdAt: '2026-12-10T10:00:00Z',
      },
    ])
    expect(hasCall(listed.fake.last(), 'limit', [25])).toBe(true)

    const added = setup({ data: notifRow })
    const created = await added.repo.addNotification({
      kind: 'step_completed',
      title: 'Step completed (+10 XP)',
      body: 'Drink water',
      href: '/',
    })
    expect(created.id).toBe('n1')
    expect(callArgs(added.fake.last(), 'insert')).toEqual([
      { user_id: USER, kind: 'step_completed', title: 'Step completed (+10 XP)', body: 'Drink water', href: '/' },
    ])

    const addedMinimal = setup({ data: { ...notifRow, body: null, href: null } })
    await addedMinimal.repo.addNotification({ kind: 'wall_posted', title: 'Posted' })
    expect(callArgs(addedMinimal.fake.last(), 'insert')).toEqual([
      { user_id: USER, kind: 'wall_posted', title: 'Posted', body: null, href: null },
    ])

    const marked = setup({ data: null })
    await marked.repo.markNotificationRead('n1')
    expect(hasCall(marked.fake.last(), 'eq', ['id', 'n1'])).toBe(true)
    expect(hasCall(marked.fake.last(), 'is', ['read_at', null])).toBe(true)

    await marked.repo.markAllNotificationsRead()
    expect(hasCall(marked.fake.last(), 'eq', ['user_id', USER])).toBe(true)
    expect(hasCall(marked.fake.last(), 'is', ['read_at', null])).toBe(true)

    await marked.repo.clearNotifications()
    expect(hasCall(marked.fake.last(), 'delete', [])).toBe(true)
    expect(hasCall(marked.fake.last(), 'eq', ['user_id', USER])).toBe(true)
  })
})
