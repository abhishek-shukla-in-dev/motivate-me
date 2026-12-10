import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './data/localRepo'
import { addDays, dayKeyFor } from './lib/time'
import { resetHiddenGuides } from './lib/guideDismissal'

const LOCAL_USER_KEY = 'motivate-me:local-user'
const ONBOARDED_USER = 'user-onboarded-smoke'

// Smoke test: renders the whole app in local mode (no Supabase env vars).
// Verifies providers, routing, the Today screen, and the Wall navigation.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = dayKeyFor(new Date(), 'UTC')
const YESTERDAY = addDays(TODAY, -1)

/** An onboarded local user, so the first-run card does not get in the way. */
async function onboardedRepo() {
  localStorage.setItem(LOCAL_USER_KEY, ONBOARDED_USER)
  const repo = createLocalRepo(ONBOARDED_USER, 'UTC')
  await repo.completeOnboarding()
  return repo
}

function buttonByLabel(container: HTMLElement, label: string) {
  const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!button) throw new Error(`No button labelled "${label}"`)
  return button
}

async function flush(times = 5) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('App (local mode smoke test)', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    localStorage.removeItem(LOCAL_USER_KEY)
    sessionStorage.clear()
    window.history.pushState({}, '', '/')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('renders the Today screen with a boost and tiny steps', async () => {
    await act(async () => {
      root.render(<App />)
    })
    await flush()

    expect(container.textContent).toContain('Daily Boost')
    expect(container.textContent).toContain("Today's tiny steps")
    expect(container.querySelector('nav[aria-label="Main"]')).not.toBeNull()
  })

  it('invites a new user to start with a starter goal', async () => {
    await act(async () => {
      root.render(<App />)
    })
    await flush()

    expect(container.textContent).toContain('Start with one small win')
    expect(container.textContent).toContain('Skip for now')
  })

  it('lets an onboarded user reopen starter ideas and close them again', async () => {
    // A goal and a step, so the guide is not already showing on its own.
    const repo = await onboardedRepo()
    const goal = await repo.createGoal('Read more')
    await repo.addStep(goal.id, 'Read the intro', TODAY)

    await act(async () => {
      root.render(<App />)
    })
    await flush()

    expect(container.textContent).not.toContain('Start with one small win')
    const open = [...container.querySelectorAll('button')].find((b) => b.textContent === '+ Starter ideas')
    expect(open).toBeDefined()

    await act(async () => {
      open!.click()
    })
    await flush()
    expect(container.textContent).toContain('Start with one small win')

    const close = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Close')
    await act(async () => {
      close!.click()
    })
    await flush()
    expect(container.textContent).not.toContain('Start with one small win')
  })

  it('adds a tiny step from the Today form for a user whose goals load after mount', async () => {
    localStorage.setItem(LOCAL_USER_KEY, ONBOARDED_USER)
    const repo = createLocalRepo(ONBOARDED_USER, 'UTC')
    await repo.completeOnboarding()
    await repo.createGoal('Read more')

    await act(async () => {
      root.render(<App />)
    })
    await flush()

    const input = container.querySelector<HTMLInputElement>('#step-text')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(input, 'Read the first paragraph')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const add = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Add for today')!
    await act(async () => {
      add.click()
    })
    await flush()

    expect(container.textContent).toContain('Read the first paragraph')
    expect(container.textContent).toContain('0/1 steps done today')
  })

  it('shows the weekly recap for a new user with an empty week', async () => {
    window.history.pushState({}, '', '/recap')
    await act(async () => {
      root.render(<App />)
    })
    await flush()

    expect(container.textContent).toContain('Your last 7 days')
    expect(container.textContent).toContain('Every week starts with one small step')
  })

  it('navigates to the Wall and shows the anonymous note form', async () => {
    window.history.pushState({}, '', '/wall')
    await act(async () => {
      root.render(<App />)
    })
    await flush()

    expect(container.textContent).toContain('Leave a note of encouragement')
    expect(container.textContent).toContain('The wall')
  })

  describe('the starting guide', () => {
    async function openToday() {
      await act(async () => {
        root.render(<App />)
      })
      await flush()
    }

    async function clickText(text: string) {
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent === text)
      if (!button) throw new Error(`No button "${text}"`)
      await act(async () => {
        button.click()
      })
      await flush()
    }

    const GUIDE = 'Start with one small win'

    it('shows automatically to an onboarded user who has no goals', async () => {
      await onboardedRepo()
      await openToday()
      expect(container.textContent).toContain(GUIDE)
      expect(container.textContent).not.toContain('You have a goal but no step yet')
    })

    it('labels the button "Skip for now" when it shows on its own, "Close" when reopened by hand', async () => {
      await onboardedRepo()
      await openToday()
      const labels = () => [...container.querySelectorAll('button')].map((b) => b.textContent)
      expect(labels()).toContain('Skip for now')
      expect(labels()).not.toContain('Close')
    })

    it('shows automatically, with a different hint, when there is a goal but no step', async () => {
      const repo = await onboardedRepo()
      await repo.createGoal('Read more')
      await openToday()
      expect(container.textContent).toContain(GUIDE)
      expect(container.textContent).toContain('You have a goal but no step yet')
    })

    it('does not show once the user has a goal with a step', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      await repo.addStep(goal.id, 'Read the intro', TODAY)
      await openToday()
      expect(container.textContent).not.toContain(GUIDE)
    })

    it('counts finished and past steps, so a returning user is not nagged', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      const old = await repo.addStep(goal.id, 'Read the intro', YESTERDAY)
      await repo.completeStep(old.id)
      await openToday()
      expect(container.textContent).not.toContain(GUIDE)
    })

    it('shows again when the only steps belong to an archived goal', async () => {
      const repo = await onboardedRepo()
      const archived = await repo.createGoal('Old goal')
      await repo.addStep(archived.id, 'Old step', TODAY)
      await repo.archiveGoal(archived.id)
      await repo.createGoal('Fresh goal')
      await openToday()
      expect(container.textContent).toContain(GUIDE)
    })

    it('comes back when a user deletes their last step', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      const step = await repo.addStep(goal.id, 'Read the intro', TODAY)
      await repo.deleteStep(step.id)
      await openToday()
      expect(container.textContent).toContain(GUIDE)
    })

    it('can be closed for this login, and stays closed while moving around the app', async () => {
      await onboardedRepo()
      await openToday()
      await clickText('Skip for now')
      expect(container.textContent).not.toContain(GUIDE)

      // Leaving Today and coming back, or reloading the tab, keeps it closed.
      await act(async () => root.unmount())
      root = createRoot(container)
      await openToday()
      expect(container.textContent).not.toContain(GUIDE)
    })

    it('returns at the next login after being closed', async () => {
      await onboardedRepo()
      await openToday()
      await clickText('Skip for now')
      expect(container.textContent).not.toContain(GUIDE)

      // Signing out clears the hidden flag.
      resetHiddenGuides()
      await act(async () => root.unmount())
      root = createRoot(container)
      await openToday()
      expect(container.textContent).toContain(GUIDE)
    })

    it('can still be reopened by hand after closing it', async () => {
      await onboardedRepo()
      await openToday()
      await clickText('Skip for now')
      await clickText('+ Starter ideas')
      expect(container.textContent).toContain(GUIDE)
      await clickText('Hide starter ideas')
      expect(container.textContent).not.toContain(GUIDE)
    })

    it('the toggle reads "Hide starter ideas" while the guide is showing by itself', async () => {
      await onboardedRepo()
      await openToday()
      const toggle = [...container.querySelectorAll('button')].find(
        (b) => b.textContent === 'Hide starter ideas',
      )
      expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    })

    it('picking a starter creates the goal and step and makes the guide go away', async () => {
      const repo = await onboardedRepo()
      await openToday()
      await clickText('Move more')
      expect(await repo.listGoals()).toHaveLength(1)
      expect(await repo.listSteps()).toHaveLength(1)
      expect(container.textContent).not.toContain(GUIDE)
    })
  })

  describe('carry-over and repeating steps on Today', () => {
    async function openToday() {
      await act(async () => {
        root.render(<App />)
      })
      await flush()
    }

    async function click(button: HTMLElement) {
      await act(async () => {
        button.click()
      })
      await flush()
    }

    it('offers yesterday\'s unfinished step and moves it into today', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      await repo.addStep(goal.id, 'Read the intro', YESTERDAY)

      await openToday()
      expect(container.textContent).toContain('From earlier')
      expect(container.textContent).toContain('Yesterday')
      expect(container.textContent).toContain('0/0 steps done today')

      await click(buttonByLabel(container, 'Move to today: Read the intro'))

      expect(container.textContent).not.toContain('From earlier')
      expect(container.textContent).toContain('0/1 steps done today')
      expect((await repo.listSteps())[0].scheduledFor).toBe(TODAY)
    })

    it('lets a leftover step go without touching finished history', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      await repo.addStep(goal.id, 'Read the intro', YESTERDAY)
      const done = await repo.addStep(goal.id, 'Read a page', YESTERDAY)
      await repo.completeStep(done.id)

      await openToday()
      await click(buttonByLabel(container, 'Let go: Read the intro'))

      expect(container.textContent).not.toContain('From earlier')
      expect((await repo.listSteps()).map((s) => s.text)).toEqual(['Read a page'])
    })

    it('does not show a From earlier card when nothing is left over', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Read more')
      const done = await repo.addStep(goal.id, 'Read a page', YESTERDAY)
      await repo.completeStep(done.id)

      await openToday()
      expect(container.textContent).not.toContain('From earlier')
    })

    it('brings a repeating step back each day, once, and does not offer yesterday\'s copy', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Health')
      const template = await repo.createRepeatingStep(goal.id, 'Drink water')
      await repo.addRepeatedStep(template, YESTERDAY)

      await openToday()
      expect(container.textContent).toContain('Drink water')
      expect(container.textContent).toContain('Repeats daily')
      expect(container.textContent).not.toContain('From earlier')

      // Opening Today again must not create a second copy.
      await act(async () => root.unmount())
      root = createRoot(container)
      await openToday()
      const todays = (await repo.listSteps()).filter((s) => s.scheduledFor === TODAY)
      expect(todays).toHaveLength(1)
    })

    it('adds a repeating step from the Today form', async () => {
      const repo = await onboardedRepo()
      await repo.createGoal('Health')
      await openToday()

      const input = container.querySelector<HTMLInputElement>('#step-text')!
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(input, 'Stretch')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await click(container.querySelector<HTMLInputElement>('input[type="checkbox"]')!)
      await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Add for today')!)

      expect((await repo.listRepeatingSteps()).map((t) => t.text)).toEqual(['Stretch'])
      expect(container.textContent).toContain('Repeats daily')
    })
  })

  describe('managing goals and steps', () => {
    async function openGoals() {
      window.history.pushState({}, '', '/goals')
      await act(async () => {
        root.render(<App />)
      })
      await flush()
    }

    async function click(button: HTMLElement) {
      await act(async () => {
        button.click()
      })
      await flush()
    }

    async function typeInto(input: HTMLInputElement, value: string) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }

    it('edits an unfinished step', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Write more')
      await repo.addStep(goal.id, 'Write a sentnce', TODAY)

      await openGoals()
      await click(buttonByLabel(container, 'Edit: Write a sentnce'))
      await typeInto(container.querySelector<HTMLInputElement>('input[aria-label="Step text"]')!, 'Write a sentence')
      await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Save')!)

      expect(container.textContent).toContain('Write a sentence')
      expect((await repo.listSteps())[0].text).toBe('Write a sentence')
    })

    it('keeps the editor open and the step unchanged when the edit is invalid', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Write more')
      await repo.addStep(goal.id, 'Write a sentence', TODAY)

      await openGoals()
      await click(buttonByLabel(container, 'Edit: Write a sentence'))
      await typeInto(container.querySelector<HTMLInputElement>('input[aria-label="Step text"]')!, '   ')
      // Save is disabled for blank text, so nothing can be submitted.
      const save = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Save')!
      expect(save.disabled).toBe(true)
      expect((await repo.listSteps())[0].text).toBe('Write a sentence')
    })

    it('deletes an unfinished step but offers no actions on a finished one', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Write more')
      await repo.addStep(goal.id, 'Draft the title', TODAY)
      const done = await repo.addStep(goal.id, 'Open the file', TODAY)
      await repo.completeStep(done.id)

      await openGoals()
      expect(container.querySelector('button[aria-label="Delete: Open the file"]')).toBeNull()
      expect(container.querySelector('button[aria-label="Edit: Open the file"]')).toBeNull()

      await click(buttonByLabel(container, 'Delete: Draft the title'))
      expect((await repo.listSteps()).map((s) => s.text)).toEqual(['Open the file'])
    })

    it('moves an older unfinished step to today from the goal list', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Write more')
      await repo.addStep(goal.id, 'Draft the title', YESTERDAY)

      await openGoals()
      await click(buttonByLabel(container, 'Move to today: Draft the title'))
      expect((await repo.listSteps())[0].scheduledFor).toBe(TODAY)
      expect(container.querySelector('button[aria-label="Move to today: Draft the title"]')).toBeNull()
    })

    it('renames a goal', async () => {
      const repo = await onboardedRepo()
      await repo.createGoal('Wrte more')

      await openGoals()
      await click(buttonByLabel(container, 'Rename goal: Wrte more'))
      await typeInto(container.querySelector<HTMLInputElement>('input[aria-label="Goal name"]')!, 'Write more')
      await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Save')!)

      expect(container.textContent).toContain('Write more')
      expect((await repo.listGoals())[0].title).toBe('Write more')
    })

    it('archives a goal and restores it from the archived list', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Write more')
      await repo.addStep(goal.id, 'Draft the title', TODAY)

      await openGoals()
      await click(buttonByLabel(container, 'Archive goal: Write more'))
      expect(container.textContent).toContain('Archived goals (1)')
      expect(container.querySelector('button[aria-label="Archive goal: Write more"]')).toBeNull()

      await click(buttonByLabel(container, 'Restore goal: Write more'))
      expect(container.textContent).not.toContain('Archived goals')
      expect(container.querySelector('button[aria-label="Archive goal: Write more"]')).not.toBeNull()
      expect(container.textContent).toContain('Draft the title')
    })

    it('stops a repeating step from the goal list', async () => {
      const repo = await onboardedRepo()
      const goal = await repo.createGoal('Health')
      const template = await repo.createRepeatingStep(goal.id, 'Drink water')
      await repo.addRepeatedStep(template, TODAY)

      await openGoals()
      expect(container.textContent).toContain('Repeating steps')
      // A day's copy of a repeating step has no edit or delete actions.
      expect(container.querySelector('button[aria-label="Delete: Drink water"]')).toBeNull()

      await click(buttonByLabel(container, 'Stop repeating: Drink water'))
      expect(await repo.listRepeatingSteps()).toHaveLength(0)
      expect(container.textContent).not.toContain('Repeating steps')
      // The copy is now an ordinary step that can be removed.
      expect(container.querySelector('button[aria-label="Delete: Drink water"]')).not.toBeNull()
    })
  })

  describe('forgiving streaks on Today', () => {
    async function openToday() {
      await act(async () => {
        root.render(<App />)
      })
      await flush()
    }

    /** Finishes one step on each of the given days (days ago, counted back from today). */
    async function finishOn(repo: ReturnType<typeof createLocalRepo>, daysAgo: number[]) {
      const goal = await repo.createGoal('Read more')
      for (const ago of daysAgo) {
        const step = await repo.addStep(goal.id, `Read ${ago}`, addDays(TODAY, -ago))
        await repo.completeStep(step.id)
      }
    }

    it('shows the freezes left next to the streak', async () => {
      const repo = await onboardedRepo()
      await finishOn(repo, [0])
      await openToday()
      expect(container.textContent).toContain('2 freezes left')
    })

    it('welcomes the user back after a run ends within the past week', async () => {
      const repo = await onboardedRepo()
      // Five days in a row from 10 to 6 days ago. Two freezes cover the next two
      // missed days, and the third ends the run.
      await finishOn(repo, [10, 9, 8, 7, 6])
      await openToday()
      expect(container.textContent).toContain('Welcome back. Your last run was 5 days.')
    })

    it('does not welcome back someone whose last run ended more than a week ago', async () => {
      const repo = await onboardedRepo()
      await finishOn(repo, [20, 19, 18, 17, 16])
      await openToday()
      expect(container.textContent).not.toContain('Welcome back')
    })
  })

  describe('feedback and the owner view', () => {
    it('lets anyone send feedback and confirms it was sent', async () => {
      await act(async () => {
        root.render(<App />)
      })
      await flush()
      const profileLink = container.querySelector<HTMLAnchorElement>('nav a[href="/profile"]')
      expect(profileLink).not.toBeNull()
      await act(async () => {
        profileLink!.click()
      })
      await flush()
      const link = container.querySelector<HTMLAnchorElement>('a[href="/feedback"]')
      expect(link).not.toBeNull()
      expect(link!.textContent).toBe('Send Feedback')
      await act(async () => {
        link!.click()
      })
      await flush()
      expect(container.textContent).toContain('Send feedback')

      const textarea = container.querySelector<HTMLTextAreaElement>('#feedback-body')!
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(textarea, 'The Wall needs a search box')
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const send = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Send feedback')!
      await act(async () => {
        send.click()
      })
      await flush()
      expect(container.textContent).toContain('Thanks. Your feedback was sent.')
    })

    it('does not show the Friends link, and the owner page refuses, for an ordinary user', async () => {
      window.history.pushState({}, '', '/owner')
      await act(async () => {
        root.render(<App />)
      })
      await flush()
      expect(container.querySelector('nav[aria-label="Main"] a[href="/owner"]')).toBeNull()
      expect(container.textContent).toContain('only for the admin')
    })
  })
})
