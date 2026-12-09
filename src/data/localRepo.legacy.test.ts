import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './localRepo'

/** What the app saved before runs stored their own length and reward. */
function saveLegacyRun(userId: string, challengeId: string) {
  const repo = createLocalRepo(userId, 'UTC')
  return repo.enroll(challengeId, '2026-12-01', { durationDays: 7, xpReward: 100 }).then(() => {
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    for (const run of state.enrollments) {
      delete run.durationDays
      delete run.xpReward
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))
    return repo
  })
}

describe('local repo with older saved data', () => {
  beforeEach(() => localStorage.removeItem(LOCAL_STORAGE_KEY))

  it('gives a run saved without its terms the length and reward from the catalog', async () => {
    const probe = createLocalRepo('legacy', 'UTC')
    const challenge = (await probe.listChallenges())[0]
    localStorage.removeItem(LOCAL_STORAGE_KEY)

    const repo = await saveLegacyRun('legacy', challenge.id)
    const [run] = await repo.listEnrollments()

    expect(run.durationDays).toBe(challenge.durationDays)
    expect(run.xpReward).toBe(challenge.xpReward)
  })

  it('keeps terms that were saved, even when the catalog has since changed', async () => {
    const repo = createLocalRepo('legacy', 'UTC')
    const challenge = (await repo.listChallenges())[0]
    await repo.enroll(challenge.id, '2026-12-01', { durationDays: 21, xpReward: 999 })

    const [run] = await repo.listEnrollments()

    expect(run.durationDays).toBe(21)
    expect(run.xpReward).toBe(999)
  })

  it('falls back to seven days and no reward for a run whose challenge is not in the catalog', async () => {
    const repo = await saveLegacyRun('legacy', 'a-challenge-that-was-removed')
    const [run] = await repo.listEnrollments()

    expect(run.durationDays).toBe(7)
    expect(run.xpReward).toBe(0)
  })

  it('keeps one saved term when only the other is missing', async () => {
    const repo = createLocalRepo('legacy', 'UTC')
    const challenge = (await repo.listChallenges())[0]
    await repo.enroll(challenge.id, '2026-12-01', { durationDays: 14, xpReward: 50 })
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    delete state.enrollments[0].xpReward
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))

    const [run] = await repo.listEnrollments()

    expect(run.durationDays).toBe(14)
    expect(run.xpReward).toBe(challenge.xpReward)
  })

  it('starts fresh when the saved data is damaged', async () => {
    localStorage.setItem(LOCAL_STORAGE_KEY, '{broken')
    const repo = createLocalRepo('legacy', 'UTC')
    expect(await repo.listEnrollments()).toEqual([])
    expect((await repo.getProfile()).id).toBe('legacy')
  })

  it('starts fresh for a different person on the same browser', async () => {
    const first = createLocalRepo('first', 'UTC')
    await first.createGoal('First person’s goal')

    const second = createLocalRepo('second', 'UTC')

    expect(await second.listGoals()).toEqual([])
  })

  it('gives goals saved before target days and finishing existed empty values', async () => {
    const repo = createLocalRepo('legacy', 'UTC')
    await repo.createGoal('Old goal')
    await repo.createGoal('Old archived goal')
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    for (const goal of state.goals) {
      delete goal.targetDay
      delete goal.completedAt
    }
    state.goals[1].archived = true
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))

    const [active] = await repo.listGoals()
    const [archived] = await repo.listArchivedGoals()

    expect(active).toMatchObject({ title: 'Old goal', targetDay: null, completedAt: null })
    expect(archived).toMatchObject({ title: 'Old archived goal', targetDay: null, completedAt: null })
  })

  it('gives a profile saved before boost themes existed an empty list', async () => {
    const repo = createLocalRepo('legacy', 'UTC')
    await repo.getProfile()
    await repo.completeOnboarding()
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    delete state.profile.boostThemes
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))

    expect((await repo.getProfile()).boostThemes).toEqual([])
    await repo.updateProfile({ boostThemes: ['focus'] })
    expect((await repo.getProfile()).boostThemes).toEqual(['focus'])
  })

  it('gives a repeating step saved before weekday schedules existed all seven days', async () => {
    const repo = createLocalRepo('legacy', 'UTC')
    const goal = await repo.createGoal('Move')
    await repo.createRepeatingStep(goal.id, 'Stretch')
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    delete state.repeating[0].daysOfWeek
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))

    const [habit] = await repo.listRepeatingSteps()
    expect(habit.daysOfWeek).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
})
