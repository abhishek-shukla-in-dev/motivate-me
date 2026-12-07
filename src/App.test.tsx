import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './data/localRepo'

const LOCAL_USER_KEY = 'motivate-me:local-user'
const ONBOARDED_USER = 'user-onboarded-smoke'

// Smoke test: renders the whole app in local mode (no Supabase env vars).
// Verifies providers, routing, the Today screen, and the Wall navigation.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
})
