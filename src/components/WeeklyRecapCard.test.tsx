import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppContext, type AppContextValue } from '../app/appContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { TinyStep } from '../data/types'
import { isRecapCardDismissed } from '../lib/recapCardDismissal'
import { isMonday } from '../lib/time'
import { WeeklyRecapCard } from './WeeklyRecapCard'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = '2026-12-07'

function contextFor(repo: Repo): AppContextValue {
  return {
    repo,
    userId: 'recap-card-test',
    profile: { id: 'recap-card-test', displayName: 'Friend', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '', boostThemes: [] },
    today: TODAY,
    settings: { wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 },
    refreshProfile: async () => {},
    refreshSettings: async () => {},
    notify: () => {},
  }
}

/** A step finished two days ago, inside the last seven days. */
const finishedStep: TinyStep = {
  id: 'step-1',
  goalId: 'goal-1',
  text: 'Read one page',
  scheduledFor: '2026-12-05',
  completedAt: '2026-12-05T10:00:00Z',
} as TinyStep

describe('WeeklyRecapCard', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    localStorage.removeItem('motivate-me:recap-card-dismissed')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function render(repo: Repo) {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <AppContext.Provider value={contextFor(repo)}>
            <WeeklyRecapCard />
          </AppContext.Provider>
        </MemoryRouter>,
      )
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  function button(label: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
    if (!found) throw new Error(`No button "${label}"`)
    return found
  }

  it('shows the last seven days with a link to the full recap', async () => {
    const base = createLocalRepo('recap-card-test', 'UTC')
    const repo: Repo = { ...base, listSteps: async () => [finishedStep] }
    await render(repo)

    expect(container.textContent).toContain('Your last 7 days')
    expect(container.textContent).toContain('1 tiny step finished')
    expect(container.querySelector('a[href="/recap"]')?.textContent).toBe('See the full recap')
  })

  it('shows nothing when there was no activity', async () => {
    await render(createLocalRepo('recap-card-test', 'UTC'))
    expect(container.textContent).not.toContain('Your last 7 days')
  })

  it('hides for the rest of the week once dismissed, and stays hidden after a reload', async () => {
    const base = createLocalRepo('recap-card-test', 'UTC')
    const repo: Repo = { ...base, listSteps: async () => [finishedStep] }
    await render(repo)

    await act(async () => {
      button('Dismiss').click()
    })
    expect(container.textContent).not.toContain('Your last 7 days')
    expect(isRecapCardDismissed(TODAY)).toBe(true)

    act(() => root.unmount())
    root = createRoot(container)
    await render(repo)
    expect(container.textContent).not.toContain('Your last 7 days')
  })

  it('recognises Mondays', () => {
    expect(isMonday(TODAY)).toBe(true)
    expect(isMonday('2026-12-08')).toBe(false)
    expect(isMonday('2026-12-14')).toBe(true)
  })
})
