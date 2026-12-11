import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { mountPage, type Mounted } from '../test/pageHarness'
import { GoalsPage } from './GoalsPage'

// Ideas come from a server, which only exists when Supabase is set up.
vi.mock('../lib/stepIdeas', () => ({ suggestIdeas: vi.fn(async () => ['Open the file', 'Write one line']) }))

const TODAY = '2026-12-09'
const YESTERDAY = '2026-12-08'
const TOMORROW = '2026-12-10'
const GENERIC = 'Something went wrong. Please try again.'

describe('GoalsPage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  function newRepo(): Repo {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    return createLocalRepo('goals-test', 'UTC')
  }

  function broken(base: Repo, methods: Partial<Record<keyof Repo, unknown>>): Repo {
    return Object.assign(Object.create(base) as Repo, methods)
  }

  async function open(repo: Repo, settings: { stepIdeasEnabled?: boolean } = {}) {
    page = await mountPage(<GoalsPage />, { repo, fresh: false, today: TODAY, settings })
    return page
  }

  const goalButton = (view: Mounted, verb: string, title: string) =>
    view.get<HTMLButtonElement>(`button[aria-label="${verb}: ${title}"]`)

  describe('creating a goal', () => {
    it('creates a goal from the title, trimmed, and clears the box', async () => {
      const repo = newRepo()
      const view = await open(repo)

      await view.type(view.get('#goal-title'), '  Write the report  ')
      await view.submit(view.get('#goal-title').closest('form')!)

      expect((await repo.listGoals()).map((g) => g.title)).toEqual(['Write the report'])
      expect(view.messages).toEqual(['Goal created. Now add a tiny step.'])
      expect(view.get<HTMLInputElement>('#goal-title').value).toBe('')
      expect(view.text()).toContain('Write the report')
      expect(view.text()).toContain('0 of 0 steps done')
      expect(view.text()).not.toContain('No goals yet.')
    })

    it('keeps Create goal off until there is a title, and ignores a blank form', async () => {
      const repo = newRepo()
      const view = await open(repo)

      expect((view.button('Create goal') as HTMLButtonElement).disabled).toBe(true)
      await view.type(view.get('#goal-title'), '   ')
      expect((view.button('Create goal') as HTMLButtonElement).disabled).toBe(true)
      await view.submit(view.get('#goal-title').closest('form')!)

      expect(await repo.listGoals()).toEqual([])
      expect(view.messages).toEqual([])
    })

    it('invites a first goal while there are none', async () => {
      const view = await open(newRepo())
      expect(view.text()).toContain('No goals yet. Big things start with one small goal.')
    })

    it('keeps the title and says something went wrong when the goal cannot be saved', async () => {
      const view = await open(broken(newRepo(), { createGoal: () => Promise.reject(new Error('offline')) }))

      await view.type(view.get('#goal-title'), 'Write the report')
      await view.submit(view.get('#goal-title').closest('form')!)

      expect(view.messages).toEqual([GENERIC])
      expect(view.get<HTMLInputElement>('#goal-title').value).toBe('Write the report')
    })

    it('says something went wrong when the goals cannot be loaded', async () => {
      const view = await open(broken(newRepo(), { listGoals: () => Promise.reject(new Error('offline')) }))
      expect(view.messages).toEqual([GENERIC])
    })
  })

  describe('renaming a goal', () => {
    it('renames in place, trimming extra spaces', async () => {
      const repo = newRepo()
      await repo.createGoal('Old name')
      const view = await open(repo)

      await view.click(goalButton(view, 'Rename goal', 'Old name'))
      const input = view.get<HTMLInputElement>('input[aria-label="Goal name"]')
      expect(input.value).toBe('Old name')
      await view.type(input, '  New   name ')
      await view.submit(view.get('form[aria-label="Goal name"]'))

      expect((await repo.listGoals()).map((g) => g.title)).toEqual(['New name'])
      expect(view.messages).toEqual(['Goal renamed.'])
      expect(view.query('form[aria-label="Goal name"]')).toBeNull()
      expect(view.text()).toContain('New name')
    })

    it('keeps the editor open and explains when the name is too long', async () => {
      const repo = newRepo()
      await repo.createGoal('Old name')
      const view = await open(repo)

      await view.click(goalButton(view, 'Rename goal', 'Old name'))
      await view.type(view.get('input[aria-label="Goal name"]'), 'x'.repeat(121))
      await view.submit(view.get('form[aria-label="Goal name"]'))

      expect(view.messages).toEqual(['Keep goal names under 120 characters.'])
      expect(view.query('form[aria-label="Goal name"]')).not.toBeNull()
      expect((await repo.listGoals()).map((g) => g.title)).toEqual(['Old name'])
    })

    it('goes back to the goal on Cancel without changing it', async () => {
      const repo = newRepo()
      await repo.createGoal('Old name')
      const view = await open(repo)

      await view.click(goalButton(view, 'Rename goal', 'Old name'))
      await view.click(view.get('form[aria-label="Goal name"] button[type="button"]'))

      expect(view.query('form[aria-label="Goal name"]')).toBeNull()
      expect(view.text()).toContain('Old name')
      expect(view.messages).toEqual([])
    })
  })

  describe('archiving and restoring', () => {
    it('archives a goal, lists it under Archived goals, and restores it from there', async () => {
      const repo = newRepo()
      await repo.createGoal('Old goal')
      const view = await open(repo)

      await view.click(goalButton(view, 'Archive goal', 'Old goal'))
      expect(view.messages).toEqual(['Goal archived. You can restore it below.'])
      expect(view.text()).toContain('Archived goals (1)')
      expect(view.query('button[aria-label="Archive goal: Old goal"]')).toBeNull()

      await view.click(goalButton(view, 'Restore goal', 'Old goal'))

      expect(view.messages).toEqual(['Goal archived. You can restore it below.', 'Goal restored.'])
      expect(view.text()).not.toContain('Archived goals')
      expect((await repo.listGoals()).map((g) => g.title)).toEqual(['Old goal'])
    })

    it('says something went wrong when a goal cannot be archived, and leaves it in place', async () => {
      const repo = newRepo()
      await repo.createGoal('Old goal')
      const view = await open(broken(repo, { archiveGoal: () => Promise.reject(new Error('offline')) }))

      await view.click(goalButton(view, 'Archive goal', 'Old goal'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.undos).toEqual([])
      expect(view.query('button[aria-label="Archive goal: Old goal"]')).not.toBeNull()
    })

    it('says something went wrong when a goal cannot be restored', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Old goal')
      await repo.archiveGoal(goal.id)
      const view = await open(broken(repo, { restoreGoal: () => Promise.reject(new Error('offline')) }))

      await view.click(goalButton(view, 'Restore goal', 'Old goal'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Archived goals (1)')
    })
  })

  describe('adding steps to a goal', () => {
    it('adds a step for today and refreshes the person’s progress', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'Open the document')
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      const steps = await repo.listSteps()
      expect(steps.map((s) => [s.goalId, s.text, s.scheduledFor])).toEqual([[goal.id, 'Open the document', TODAY]])
      expect(view.messages).toEqual(['Step added for today.'])
      expect(view.refreshes.profile).toBe(1)
      expect(view.text()).toContain('Open the document')
      expect(view.text()).toContain('0 of 1 steps done')
    })

    it('adds a step that comes back every day, and shows it under "Repeating steps"', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'Stretch')
      await view.click(view.get('input[type="checkbox"]'))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Step added. It will come back every day. You earned Habit Builder!'])
      expect(await repo.listRepeatingSteps()).toHaveLength(1)
      expect(view.text()).toContain('Repeating steps')
      expect(view.text()).toContain('Every day')
      expect(view.text()).toContain('Repeats daily')
    })

    it('adds a weekday-only repeating step and shows its schedule', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'Standup prep')
      await view.click(view.get('input[type="checkbox"]'))
      await view.click(view.button('Weekdays'))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Step added. Repeats: Weekdays. You earned Habit Builder!'])
      expect((await repo.listRepeatingSteps())[0].daysOfWeek).toEqual([1, 2, 3, 4, 5])
      expect(view.text()).toContain('Weekdays')
    })

    it('stops a repeating step', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)
      await view.type(view.get('#step-text'), 'Stretch')
      await view.click(view.get('input[type="checkbox"]'))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      await view.click(view.get('button[aria-label="Stop repeating: Stretch"]'))

      expect(view.messages.at(-1)).toBe('Stopped repeating.')
      expect(await repo.listRepeatingSteps()).toEqual([])
      expect(view.query('button[aria-label="Stop repeating: Stretch"]')).toBeNull()
    })

    it('says something went wrong when stopping a repeat fails', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.createRepeatingStep(goal.id, 'Stretch')
      const view = await open(broken(repo, { deleteRepeatingStep: () => Promise.reject(new Error('offline')) }))

      await view.click(view.get('button[aria-label="Stop repeating: Stretch"]'))

      expect(view.messages).toEqual([GENERIC])
    })

    it('shows the reason when a step is too long, and keeps what was typed', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'x'.repeat(121))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toHaveLength(1)
      expect(view.messages[0]).not.toBe(GENERIC)
      expect(await repo.listSteps()).toEqual([])
      expect(view.get<HTMLInputElement>('#step-text').value).toHaveLength(121)
    })
  })

  describe('managing steps', () => {
    async function withSteps() {
      const repo = newRepo()
      const goal = await repo.createGoal('Write')
      await repo.addStep(goal.id, 'Open the document', TODAY)
      await repo.addStep(goal.id, 'Plan the outline', TOMORROW)
      await repo.addStep(goal.id, 'Old thought', YESTERDAY)
      const finished = await repo.addStep(goal.id, 'Finished already', YESTERDAY)
      await repo.completeStep(finished.id)
      return { repo, goal }
    }

    it('lists newest first, with Today, a date, and Done as each step’s status', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)

      const rows = [...view.container.querySelectorAll('ul li')].map((li) => li.textContent ?? '')
      const order = ['Plan the outline', 'Open the document', 'Old thought', 'Finished already'].map((text) =>
        rows.findIndex((row) => row.includes(text)),
      )
      expect(order).toEqual([...order].sort((a, b) => a - b))
      expect(order.every((i) => i >= 0)).toBe(true)
      expect(view.text()).toContain(`Plan the outline${TOMORROW}`)
      expect(view.text()).toContain('Open the documentToday')
      expect(view.text()).toContain('Finished alreadyDone')
      expect(view.text()).toContain('1 of 4 steps done')
    })

    it('offers no actions on a finished step', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)
      expect(view.query('button[aria-label="Edit: Finished already"]')).toBeNull()
      expect(view.query('button[aria-label="Delete: Finished already"]')).toBeNull()
    })

    it('offers Move to today only on steps that are not already today', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)
      expect(view.query('button[aria-label="Move to today: Open the document"]')).toBeNull()
      expect(view.query('button[aria-label="Move to today: Plan the outline"]')).not.toBeNull()
    })

    it('moves a step to today', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)

      await view.click(view.get('button[aria-label="Move to today: Plan the outline"]'))

      expect(view.messages).toEqual(['Moved to today.'])
      expect((await repo.listSteps()).find((s) => s.text === 'Plan the outline')?.scheduledFor).toBe(TODAY)
      expect(view.query('button[aria-label="Move to today: Plan the outline"]')).toBeNull()
    })

    it('says something went wrong when a step cannot be moved', async () => {
      const { repo } = await withSteps()
      const view = await open(broken(repo, { moveStep: () => Promise.reject(new Error('offline')) }))

      await view.click(view.get('button[aria-label="Move to today: Plan the outline"]'))

      expect(view.messages).toEqual([GENERIC])
    })

    it('edits a step in place', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)

      await view.click(view.get('button[aria-label="Edit: Open the document"]'))
      const input = view.get<HTMLInputElement>('input[aria-label="Step text"]')
      expect(input.value).toBe('Open the document')
      await view.type(input, 'Open the draft')
      await view.submit(view.get('form[aria-label="Step text"]'))

      expect(view.messages).toEqual(['Step updated.'])
      expect((await repo.listSteps()).map((s) => s.text)).toContain('Open the draft')
      expect(view.query('form[aria-label="Step text"]')).toBeNull()
    })

    it('keeps the editor open and explains when the new text is not allowed', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)

      await view.click(view.get('button[aria-label="Edit: Open the document"]'))
      await view.type(view.get('input[aria-label="Step text"]'), 'x'.repeat(121))
      await view.submit(view.get('form[aria-label="Step text"]'))

      expect(view.messages).toHaveLength(1)
      expect(view.query('form[aria-label="Step text"]')).not.toBeNull()
    })

    it('closes the step editor on Cancel', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)

      await view.click(view.get('button[aria-label="Edit: Open the document"]'))
      await view.click(view.get('form[aria-label="Step text"] button[type="button"]'))

      expect(view.query('form[aria-label="Step text"]')).toBeNull()
      expect(view.messages).toEqual([])
    })

    it('says a step is gone when it was finished in another tab before it was edited', async () => {
      const { repo } = await withSteps()
      const view = await open(repo)
      const step = (await repo.listSteps()).find((s) => s.text === 'Open the document')!

      await view.click(view.get('button[aria-label="Edit: Open the document"]'))
      await repo.completeStep(step.id)
      await view.submit(view.get('form[aria-label="Step text"]'))

      expect(view.messages).toHaveLength(1)
      expect(view.messages[0]).not.toBe(GENERIC)
    })
  })

  describe('step ideas', () => {
    it('offers "Get step ideas" on each goal only while step ideas are switched on', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')

      const on = await open(repo, { stepIdeasEnabled: true })
      expect(on.hasButton('Get step ideas')).toBe(true)
      on.unmount()

      const off = await open(repo, { stepIdeasEnabled: false })
      expect(off.hasButton('Get step ideas')).toBe(false)
    })

    it('shows the ideas for the goal, and picking one fills in the step', async () => {
      const repo = newRepo()
      await repo.createGoal('Write')
      const view = await open(repo)

      await view.click(view.button('Get step ideas'))
      await view.click(view.button('Write one line'))

      expect(view.get<HTMLInputElement>('#step-text').value).toBe('Write one line')
    })
  })
})
