import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { mountPage, type Mounted } from '../test/pageHarness'
import { GoalsPage } from './GoalsPage'

vi.mock('../lib/stepIdeas', () => ({ suggestIdeas: vi.fn(async () => []) }))

const TODAY = '2026-12-09'
const GENERIC = 'Something went wrong. Please try again.'

describe('GoalsPage: target dates and finishing goals', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const newRepo = (): Repo => createLocalRepo('goals-test', 'UTC')
  const broken = (base: Repo, methods: Partial<Record<keyof Repo, unknown>>): Repo =>
    Object.assign(Object.create(base) as Repo, methods)

  async function open(repo: Repo) {
    page = await mountPage(<GoalsPage />, { repo, fresh: false, today: TODAY })
    return page
  }

  const button = (view: Mounted, label: string) => view.get<HTMLButtonElement>(`button[aria-label="${label}"]`)

  describe('target date', () => {
    it('shows a date field with today as the earliest day, and no clear button until one is set', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      const input = view.get<HTMLInputElement>('input[type="date"]')
      expect(input.min).toBe(TODAY)
      expect(input.value).toBe('')
      expect(view.get('label[for^="target-"]').textContent).toBe('Target date (optional)')
      expect(view.query('button[aria-label^="Clear target date"]')).toBeNull()
      expect(view.text()).toContain('0 of 0 steps done')
      expect(view.text()).not.toContain('days left')
    })

    it('saves a target day and says how many days are left', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.type(view.get('input[type="date"]'), '2026-12-20')

      expect((await repo.listGoals())[0].targetDay).toBe('2026-12-20')
      expect(view.messages).toEqual(['Target day saved.'])
      expect(view.get<HTMLInputElement>('input[type="date"]').value).toBe('2026-12-20')
      expect(view.text()).toContain('0 of 0 steps done. 11 days left.')
    })

    it('refuses a day in the past with a clear message and keeps the old date', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.setGoalTarget(goal.id, '2026-12-20')
      const view = await open(repo)

      await view.type(view.get('input[type="date"]'), '2026-12-01')

      expect(view.messages).toEqual(['Pick today or a later day.'])
      expect((await repo.listGoals())[0].targetDay).toBe('2026-12-20')
      expect(view.get<HTMLInputElement>('input[type="date"]').value).toBe('2026-12-20')
    })

    it('clears the target day', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.setGoalTarget(goal.id, '2026-12-20')
      const view = await open(repo)

      await view.click(button(view, 'Clear target date: Write'))

      expect((await repo.listGoals())[0].targetDay).toBeNull()
      expect(view.messages).toEqual(['Target day cleared.'])
      expect(view.query('button[aria-label^="Clear target date"]')).toBeNull()
      expect(view.text()).not.toContain('days left')
    })

    it('is kind about a target day that has passed', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.setGoalTarget(goal.id, '2026-12-01')
      const view = await open(repo)
      expect(view.text()).toContain('Target day was 8 days ago. Pick a new one whenever you like.')
    })

    it('says something went wrong when the day cannot be saved', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(broken(repo, { setGoalTarget: () => Promise.reject(new Error('offline')) }))

      await view.type(view.get('input[type="date"]'), '2026-12-20')

      expect(view.messages).toEqual([GENERIC])
      expect(view.get<HTMLInputElement>('input[type="date"]').value).toBe('')
    })
  })

  describe('marking a goal done', () => {
    it('moves the goal to Completed goals, earns the Finisher badge, and offers Undo', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.click(button(view, 'Mark goal done: Write'))

      expect(view.messages).toEqual(['Goal done. You earned Finisher!'])
      expect(view.undos.map((u) => u.label)).toEqual(['Undo'])
      expect(view.query('button[aria-label="Archive goal: Write"]')).toBeNull()
      expect(view.text()).toContain('Completed goals (1)')
      expect(view.text()).not.toContain('Archived goals')
      expect(view.text()).toContain('Write (finished')
      expect((await repo.listBadges()).map((b) => b.key)).toContain('goal_done')
    })

    it('shows the day it was finished', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-09T10:00:00Z'))
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.click(button(view, 'Mark goal done: Write'))

      expect(view.text()).toContain('Write (finished Dec 9)')
    })

    it('brings the goal back with Undo', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)
      await view.click(button(view, 'Mark goal done: Write'))

      await view.act(() => view.undos[0].run())

      expect(view.messages).toEqual(['Goal done. You earned Finisher!', 'Goal reopened.'])
      expect((await repo.listGoals()).map((g) => g.title)).toEqual(['Write'])
      expect(view.text()).not.toContain('Completed goals')
    })

    it('gives a plainer message when the badge was already earned', async () => {
      const repo = newRepo()
      await repo.awardBadge('goal_done')
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.click(button(view, 'Mark goal done: Write'))

      expect(view.messages).toEqual(['Goal done. Well finished.'])
    })

    it('reopens a finished goal from the Completed goals list', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.completeGoal(goal.id)
      const view = await open(repo)
      expect(view.text()).toContain('Completed goals (1)')

      await view.click(button(view, 'Reopen goal: Write'))

      expect(view.messages).toEqual(['Goal reopened.'])
      expect(view.text()).not.toContain('Completed goals')
      expect(view.query('button[aria-label="Mark goal done: Write"]')).not.toBeNull()
    })

    it('lists goals that were only archived apart from finished ones', async () => {
      const repo = newRepo()
      const done = await repo.createGoal('Done goal')
      const away = await repo.createGoal('Put away')
      await repo.completeGoal(done.id)
      await repo.archiveGoal(away.id)
      const view = await open(repo)

      expect(view.text()).toContain('Completed goals (1)')
      expect(view.text()).toContain('Archived goals (1)')
      expect(view.query('button[aria-label="Reopen goal: Done goal"]')).not.toBeNull()
      expect(view.query('button[aria-label="Restore goal: Put away"]')).not.toBeNull()
      expect(view.query('button[aria-label="Restore goal: Done goal"]')).toBeNull()
    })

    it('says something went wrong when the goal cannot be finished, and keeps it active', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(broken(repo, { completeGoal: () => Promise.reject(new Error('offline')) }))

      await view.click(button(view, 'Mark goal done: Write'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.undos).toEqual([])
      expect(view.query('button[aria-label="Archive goal: Write"]')).not.toBeNull()
    })

    it('says something went wrong when a finished goal cannot be reopened', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.completeGoal(goal.id)
      const view = await open(broken(repo, { restoreGoal: () => Promise.reject(new Error('offline')) }))

      await view.click(button(view, 'Reopen goal: Write'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Completed goals (1)')
    })
  })
})
