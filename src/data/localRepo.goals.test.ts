import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './localRepo'

describe('local repo: finishing a goal', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('keeps the first finish time when a finished goal is finished again', async () => {
    const repo = createLocalRepo('goal-user', 'UTC')
    const goal = await repo.createGoal('Write')

    vi.setSystemTime(new Date('2026-12-07T09:00:00.000Z'))
    await repo.completeGoal(goal.id)
    vi.setSystemTime(new Date('2026-12-08T09:00:00.000Z'))
    await repo.completeGoal(goal.id)

    expect((await repo.listArchivedGoals())[0].completedAt).toBe('2026-12-07T09:00:00.000Z')
  })

  it('records a new finish time after the goal is reopened and finished again', async () => {
    const repo = createLocalRepo('goal-user', 'UTC')
    const goal = await repo.createGoal('Write')

    vi.setSystemTime(new Date('2026-12-07T09:00:00.000Z'))
    await repo.completeGoal(goal.id)
    await repo.restoreGoal(goal.id)
    vi.setSystemTime(new Date('2026-12-08T09:00:00.000Z'))
    await repo.completeGoal(goal.id)

    expect((await repo.listArchivedGoals())[0].completedAt).toBe('2026-12-08T09:00:00.000Z')
  })

  it('does nothing for a goal that does not exist', async () => {
    const repo = createLocalRepo('goal-user', 'UTC')
    await expect(repo.completeGoal('missing')).resolves.toBeUndefined()
    await expect(repo.setGoalTarget('missing', '2026-12-31')).resolves.toBeUndefined()
    expect(await repo.listArchivedGoals()).toEqual([])
  })
})
