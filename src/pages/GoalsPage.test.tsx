import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppContext, type AppContextValue, type NotifyAction } from '../app/appContext'
import { GoalIdeas } from '../components/GoalIdeas'
import { GOAL_IDEAS } from '../data/goalIdeas'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { GoalsPage } from './GoalsPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = '2026-12-07'

function contextFor(repo: Repo, messages: string[], undos: NotifyAction[] = []): AppContextValue {
  return {
    repo,
    userId: 'goals-test',
    profile: { id: 'goals-test', displayName: 'Friend', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '', boostThemes: [] },
    today: TODAY,
    settings: { wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 },
    refreshProfile: async () => {},
    refreshSettings: async () => {},
    notify: (message: string, action?: NotifyAction) => {
      messages.push(message)
      if (action) undos.push(action)
    },
    notifications: [],
    unreadCount: 0,
    pushNotification: async () => {},
    refreshNotifications: async () => {},
    markNotificationRead: async () => {},
    markAllNotificationsRead: async () => {},
    clearNotifications: async () => {},
  }
}

describe('GoalsPage goal ideas', () => {
  let root: Root
  let container: HTMLDivElement
  let repo: Repo
  let messages: string[]

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    repo = createLocalRepo('goals-test', 'UTC')
    messages = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  async function render() {
    await act(async () => {
      root.render(
        <AppContext.Provider value={contextFor(repo, messages)}>
          <GoalsPage />
        </AppContext.Provider>,
      )
    })
    await settle()
  }

  function ideaButtons(): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>('ul[aria-label="Goal ideas"] button')]
  }

  function ideaButton(title: string): HTMLButtonElement {
    const found = ideaButtons().find((b) => b.textContent?.includes(title))
    if (!found) throw new Error(`No idea "${title}"`)
    return found
  }

  it('shows curated goal ideas under the New goal box', async () => {
    await render()
    expect(container.textContent).toContain('Need an idea?')
    expect(ideaButtons().length).toBeGreaterThan(0)
    expect(ideaButtons()[0].textContent).toContain(GOAL_IDEAS[0].title)
  })

  it('hides an idea when a goal with that title already exists', async () => {
    await repo.createGoal('sleep better')
    await render()
    expect(ideaButtons().some((b) => b.textContent?.includes('Sleep better'))).toBe(false)
  })

  it('creates the goal with a first step for today when an idea is picked', async () => {
    await render()
    const idea = GOAL_IDEAS[0]
    await act(async () => {
      ideaButton(idea.title).click()
    })
    await settle()

    const goals = await repo.listGoals()
    expect(goals.map((g) => g.title)).toContain(idea.title)
    const goal = goals.find((g) => g.title === idea.title)!
    const steps = await repo.listSteps()
    const step = steps.find((s) => s.goalId === goal.id)
    expect(step?.text).toBe(idea.firstStep)
    expect(step?.scheduledFor).toBe(TODAY)
    expect(messages).toContain('Goal created with a first step for today.')
    // The picked idea leaves the list, because its goal now exists.
    expect(ideaButtons().some((b) => b.textContent?.includes(idea.title))).toBe(false)
  })
})

describe('GoalIdeas', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('has no Ideas for me button when AI is not available', async () => {
    await act(async () => {
      root.render(<GoalIdeas activeTitles={[]} onPick={async () => true} />)
    })
    expect(container.textContent).not.toContain('Ideas for me')
  })

  it('asks for ideas, shows Claude ideas first, and hides ones already in use', async () => {
    const onAskAi = vi.fn(async () => [
      { title: 'Learn chess', firstStep: 'Open a chess board' },
      { title: 'Read more', firstStep: 'Read a page' },
    ])
    await act(async () => {
      root.render(<GoalIdeas activeTitles={['Read more']} onPick={async () => true} onAskAi={onAskAi} />)
    })
    await act(async () => {
      container.querySelectorAll('button').forEach((b) => {
        if (b.textContent?.trim() === 'Ideas for me') b.click()
      })
    })
    await settle()

    expect(onAskAi).toHaveBeenCalledWith(['Read more'])
    const titles = [...container.querySelectorAll('ul[aria-label="Goal ideas"] button span:first-child')].map(
      (s) => s.textContent,
    )
    expect(titles[0]).toBe('Learn chess')
    expect(titles).not.toContain('Read more')
  })

  it('shows the error message when asking for ideas fails', async () => {
    const onAskAi = vi.fn(async () => {
      throw new Error('Goal ideas are unavailable right now. Write your own goal above.')
    })
    await act(async () => {
      root.render(<GoalIdeas activeTitles={[]} onPick={async () => true} onAskAi={onAskAi} />)
    })
    await act(async () => {
      container.querySelectorAll('button').forEach((b) => {
        if (b.textContent?.trim() === 'Ideas for me') b.click()
      })
    })
    await settle()
    expect(container.querySelector('[role="status"]')?.textContent).toContain('unavailable right now')
  })
})

describe('GoalsPage undo', () => {
  let root: Root
  let container: HTMLDivElement
  let repo: Repo
  let undos: NotifyAction[]

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    repo = createLocalRepo('goals-test', 'UTC')
    undos = []
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  async function render() {
    await act(async () => {
      root.render(
        <AppContext.Provider value={contextFor(repo, [], undos)}>
          <GoalsPage />
        </AppContext.Provider>,
      )
    })
    await settle()
  }

  function clickLabelled(label: string) {
    const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    if (!found) throw new Error(`No button "${label}"`)
    return found
  }

  it('removing a step offers Undo that puts it back', async () => {
    const goal = await repo.createGoal('Read more')
    await repo.addStep(goal.id, 'Read one page', TODAY)
    await render()

    await act(async () => {
      clickLabelled('Delete: Read one page').click()
    })
    await settle()
    expect(await repo.listSteps()).toHaveLength(0)

    const undo = undos.at(-1)
    expect(undo?.label).toBe('Undo')
    await act(async () => {
      await undo!.run()
    })
    await settle()
    expect((await repo.listSteps()).map((s) => s.text)).toEqual(['Read one page'])
  })

  it('archiving a goal offers Undo that restores it', async () => {
    await repo.createGoal('Read more')
    await render()

    await act(async () => {
      clickLabelled('Archive goal: Read more').click()
    })
    await settle()
    expect(await repo.listGoals()).toHaveLength(0)

    const undo = undos.at(-1)
    expect(undo?.label).toBe('Undo')
    await act(async () => {
      await undo!.run()
    })
    await settle()
    expect((await repo.listGoals()).map((g) => g.title)).toEqual(['Read more'])
  })
})
