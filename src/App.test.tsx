import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './data/localRepo'
import { addDays, dayKeyFor } from './lib/time'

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
    localStorage.setItem(LOCAL_USER_KEY, ONBOARDED_USER)
    await createLocalRepo(ONBOARDED_USER, 'UTC').completeOnboarding()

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
      expect(container.textContent).toContain('Repeats every day')
      // A day's copy of a repeating step has no edit or delete actions.
      expect(container.querySelector('button[aria-label="Delete: Drink water"]')).toBeNull()

      await click(buttonByLabel(container, 'Stop repeating: Drink water'))
      expect(await repo.listRepeatingSteps()).toHaveLength(0)
      expect(container.textContent).not.toContain('Repeats every day')
      // The copy is now an ordinary step that can be removed.
      expect(container.querySelector('button[aria-label="Delete: Drink water"]')).not.toBeNull()
    })
  })
})
