import { beforeAll, describe, expect, it } from 'vitest'
import type { Repo } from '../data/repo'

/**
 * Behaviour every repo must share, whichever store is behind it. The same checks run
 * against the local repo in the normal test run, and against a real local Supabase in
 * the database CI job. Each test makes its own data and looks only at that, so the
 * order of tests and any leftover rows do not matter.
 */
export function describeRepoContract(name: string, makeRepo: () => Promise<Repo> | Repo): void {
  describe(`repo contract: ${name}`, () => {
    let repo: Repo
    const day = new Date().toISOString().slice(0, 10)

    beforeAll(async () => {
      repo = await makeRepo()
    })

    it('reads a profile that belongs to the signed-in person', async () => {
      const profile = await repo.getProfile()
      expect(typeof profile.id).toBe('string')
      expect(profile.timezone.length).toBeGreaterThan(0)
      expect(profile.xp).toBeGreaterThanOrEqual(0)
    })

    it('saves a new display name', async () => {
      const updated = await repo.updateProfile({ displayName: 'Contract Tester' })
      expect(updated.displayName).toBe('Contract Tester')
      expect((await repo.getProfile()).displayName).toBe('Contract Tester')
    })

    it('saves boost themes and clears them again', async () => {
      const saved = await repo.updateProfile({ boostThemes: ['focus', 'habits'] })
      expect(saved.boostThemes).toEqual(['focus', 'habits'])
      expect((await repo.getProfile()).boostThemes).toEqual(['focus', 'habits'])
      // Saving other fields leaves the themes alone.
      await repo.updateProfile({ displayName: 'Contract Tester' })
      expect((await repo.getProfile()).boostThemes).toEqual(['focus', 'habits'])
      expect((await repo.updateProfile({ boostThemes: [] })).boostThemes).toEqual([])
    })

    it('adds XP to the profile', async () => {
      const before = (await repo.getProfile()).xp
      await repo.addXp(10)
      expect((await repo.getProfile()).xp).toBe(before + 10)
    })

    it('finishes onboarding once and keeps the first time', async () => {
      await repo.completeOnboarding()
      const first = (await repo.getProfile()).onboardedAt
      expect(first).toBeTruthy()
      await repo.completeOnboarding()
      expect((await repo.getProfile()).onboardedAt).toBe(first)
    })

    it('reads the settings with every field present', async () => {
      const settings = await repo.getSettings()
      expect(typeof settings.wallEnabled).toBe('boolean')
      expect(typeof settings.stepIdeasEnabled).toBe('boolean')
      expect(typeof settings.aiDailyGlobalLimit).toBe('number')
    })

    it('creates, renames, archives and restores a goal', async () => {
      const goal = await repo.createGoal('Contract goal')
      expect((await repo.listGoals()).some((g) => g.id === goal.id)).toBe(true)

      await repo.renameGoal(goal.id, 'Renamed goal')
      expect((await repo.listGoals()).find((g) => g.id === goal.id)?.title).toBe('Renamed goal')

      await repo.archiveGoal(goal.id)
      expect((await repo.listGoals()).some((g) => g.id === goal.id)).toBe(false)
      expect((await repo.listArchivedGoals()).some((g) => g.id === goal.id)).toBe(true)

      await repo.restoreGoal(goal.id)
      expect((await repo.listGoals()).some((g) => g.id === goal.id)).toBe(true)
      expect((await repo.listArchivedGoals()).some((g) => g.id === goal.id)).toBe(false)
    })

    it('sets, changes and clears a goal target day', async () => {
      const goal = await repo.createGoal('Dated goal')
      expect(goal.targetDay).toBeNull()
      expect(goal.completedAt).toBeNull()

      await repo.setGoalTarget(goal.id, '2030-03-01')
      expect((await repo.listGoals()).find((g) => g.id === goal.id)?.targetDay).toBe('2030-03-01')
      await repo.setGoalTarget(goal.id, '2030-04-02')
      expect((await repo.listGoals()).find((g) => g.id === goal.id)?.targetDay).toBe('2030-04-02')
      await repo.setGoalTarget(goal.id, null)
      expect((await repo.listGoals()).find((g) => g.id === goal.id)?.targetDay).toBeNull()
    })

    it('marks a goal done, keeps the first finish time, and reopens it', async () => {
      const goal = await repo.createGoal('Finish me')
      await repo.completeGoal(goal.id)
      expect((await repo.listGoals()).some((g) => g.id === goal.id)).toBe(false)
      const done = (await repo.listArchivedGoals()).find((g) => g.id === goal.id)
      expect(done?.archived).toBe(true)
      expect(done?.completedAt).toBeTruthy()

      await repo.completeGoal(goal.id)
      expect((await repo.listArchivedGoals()).find((g) => g.id === goal.id)?.completedAt).toBe(done?.completedAt)

      await repo.restoreGoal(goal.id)
      const reopened = (await repo.listGoals()).find((g) => g.id === goal.id)
      expect(reopened?.archived).toBe(false)
      expect(reopened?.completedAt).toBeNull()
    })

    it('puts a goal away without marking it done', async () => {
      const goal = await repo.createGoal('Just archived')
      await repo.archiveGoal(goal.id)
      expect((await repo.listArchivedGoals()).find((g) => g.id === goal.id)?.completedAt).toBeNull()
    })

    it('adds, edits, moves and removes an unfinished step', async () => {
      const goal = await repo.createGoal('Step goal')
      const step = await repo.addStep(goal.id, 'Open the doc', day)
      expect(step.completedAt).toBeNull()
      expect(step.scheduledFor).toBe(day)

      await repo.updateStepText(step.id, 'Open the outline')
      await repo.moveStep(step.id, '2030-01-02')
      const edited = (await repo.listSteps()).find((s) => s.id === step.id)
      expect(edited?.text).toBe('Open the outline')
      expect(edited?.scheduledFor).toBe('2030-01-02')

      await repo.deleteStep(step.id)
      expect((await repo.listSteps()).some((s) => s.id === step.id)).toBe(false)
    })

    it('never edits, moves or removes a finished step', async () => {
      const goal = await repo.createGoal('Finished goal')
      const step = await repo.addStep(goal.id, 'Done already', day)
      await repo.completeStep(step.id)
      const finished = (await repo.listSteps()).find((s) => s.id === step.id)
      expect(finished?.completedAt).toBeTruthy()

      await repo.updateStepText(step.id, 'Changed')
      await repo.moveStep(step.id, '2030-01-02')
      await repo.deleteStep(step.id)
      const after = (await repo.listSteps()).find((s) => s.id === step.id)
      expect(after?.text).toBe('Done already')
      expect(after?.scheduledFor).toBe(day)
      expect(after?.completedAt).toBe(finished?.completedAt)
    })

    it('adds a repeating step once per day, and forgets it when it is deleted', async () => {
      const goal = await repo.createGoal('Repeat goal')
      const template = await repo.createRepeatingStep(goal.id, 'Stretch', [1, 3, 5])
      const templates = await repo.listRepeatingSteps()
      const saved = templates.find((t) => t.id === template.id)
      expect(saved?.daysOfWeek).toEqual([1, 3, 5])

      await repo.addRepeatedStep(template, day)
      await repo.addRepeatedStep(template, day)
      const copies = (await repo.listSteps()).filter((s) => s.repeatingId === template.id)
      expect(copies).toHaveLength(1)
      expect(copies[0].scheduledFor).toBe(day)

      await repo.deleteRepeatingStep(template.id)
      expect((await repo.listRepeatingSteps()).some((t) => t.id === template.id)).toBe(false)
    })

    it('toggles a favorite on and off', async () => {
      const [boost] = await repo.listBoosts()
      expect(boost).toBeDefined()
      const startedFavorite = (await repo.listFavoriteIds()).includes(boost.id)

      const now = await repo.toggleFavorite(boost.id)
      expect(now).toBe(!startedFavorite)
      expect((await repo.listFavoriteIds()).includes(boost.id)).toBe(now)

      const back = await repo.toggleFavorite(boost.id)
      expect(back).toBe(startedFavorite)
      expect((await repo.listFavoriteIds()).includes(boost.id)).toBe(back)
    })

    it('counts new boost requests per day', async () => {
      const probe = '2031-03-04'
      const before = await repo.getBoostOffset(probe)
      expect(await repo.bumpBoostOffset(probe)).toBe(before + 1)
      expect(await repo.getBoostOffset(probe)).toBe(before + 1)
    })

    it('enrolls in a challenge, checks in once per day number, and ends the run', async () => {
      const [challenge] = await repo.listChallenges()
      expect(challenge).toBeDefined()
      const enrollment = await repo.enroll(challenge.id, day, {
        durationDays: challenge.durationDays,
        xpReward: challenge.xpReward,
      })
      expect(enrollment.status).toBe('active')
      expect(enrollment.durationDays).toBe(challenge.durationDays)

      await repo.checkIn(enrollment.id, 1, day, 'Felt good')
      await repo.checkIn(enrollment.id, 1, day, 'Again')
      const mine = (await repo.listCheckins()).filter((c) => c.enrollmentId === enrollment.id)
      expect(mine).toHaveLength(1)
      expect(mine[0].note).toBe('Felt good')

      await repo.setEnrollmentStatus(enrollment.id, 'ended')
      expect((await repo.listEnrollments()).find((e) => e.id === enrollment.id)?.status).toBe('ended')
    })

    it('awards a badge only once', async () => {
      await repo.awardBadge('first_step')
      await repo.awardBadge('first_step')
      expect((await repo.listBadges()).filter((b) => b.key === 'first_step')).toHaveLength(1)
    })

    it('posts a wall note and counts it for the day', async () => {
      const before = await repo.countMyNotes(day)
      const note = await repo.postNote('Keep going, you are doing great', day)
      expect(note.body).toBe('Keep going, you are doing great')
      expect(await repo.countMyNotes(day)).toBe(before + 1)
      expect((await repo.listCheerNotes()).some((n) => n.id === note.id)).toBe(true)
    })

    it('reacts to a note, counts it, shows it as the person\'s own, and takes it back', async () => {
      const note = await repo.postNote('A note to react to', '2030-02-01')
      expect(note.reactions).toEqual({ heart: 0, strong: 0, thanks: 0 })

      expect(await repo.toggleReaction(note.id, 'heart')).toBe(true)
      expect(await repo.toggleReaction(note.id, 'thanks')).toBe(true)
      const counted = (await repo.listCheerNotes()).find((n) => n.id === note.id)
      expect(counted?.reactions).toEqual({ heart: 1, strong: 0, thanks: 1 })
      const mine = await repo.listMyReactions([note.id])
      expect(mine.map((r) => r.kind).sort()).toEqual(['heart', 'thanks'])
      expect(mine.every((r) => r.noteId === note.id)).toBe(true)

      expect(await repo.toggleReaction(note.id, 'heart')).toBe(false)
      expect((await repo.listCheerNotes()).find((n) => n.id === note.id)?.reactions).toEqual({
        heart: 0,
        strong: 0,
        thanks: 1,
      })
      expect(await repo.listMyReactions([note.id])).toEqual([{ noteId: note.id, kind: 'thanks' }])
      expect(await repo.listMyReactions([])).toEqual([])
    })

    it('refuses a reaction on a note that does not exist, and a kind that does not exist', async () => {
      await expect(repo.toggleReaction('00000000-0000-0000-0000-000000000fff', 'heart')).rejects.toThrow(
        'That note is not available.',
      )
      const note = await repo.postNote('Another note to react to', '2030-02-02')
      await expect(repo.toggleReaction(note.id, 'angry' as never)).rejects.toThrow('That reaction is not available.')
    })

    it('takes feedback and analytics events without error', async () => {
      await expect(repo.sendFeedback('Contract feedback', 'today')).resolves.toBeUndefined()
      await expect(repo.trackEvent('contract_test', { ok: true })).resolves.toBeUndefined()
    })

    it('adds, lists, marks read, marks all read, and clears notifications', async () => {
      await repo.clearNotifications()
      expect(await repo.listNotifications()).toEqual([])

      const first = await repo.addNotification({
        kind: 'goal_added',
        title: 'Goal created',
        body: 'Contract goal',
        href: '/goals',
      })
      const second = await repo.addNotification({
        kind: 'step_completed',
        title: 'Step completed (+10 XP)',
        body: 'Contract step',
        href: '/',
      })
      expect(first.readAt).toBeNull()
      expect(second.href).toBe('/')

      const listed = await repo.listNotifications(10)
      expect(listed).toHaveLength(2)
      expect(listed.map((n) => n.id)).toContain(first.id)
      expect(listed.map((n) => n.id)).toContain(second.id)

      await repo.markNotificationRead(first.id)
      const afterOne = await repo.listNotifications(10)
      expect(afterOne.find((n) => n.id === first.id)?.readAt).toBeTruthy()
      expect(afterOne.find((n) => n.id === second.id)?.readAt).toBeNull()

      await repo.markAllNotificationsRead()
      const afterAll = await repo.listNotifications(10)
      expect(afterAll.every((n) => n.readAt !== null)).toBe(true)

      await repo.clearNotifications()
      expect(await repo.listNotifications()).toEqual([])
    })

    it('says the person is not the owner', async () => {
      expect(await repo.isOwner()).toBe(false)
    })
  })
}
