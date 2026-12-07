import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppContext, type AppContextValue } from '../app/appContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { FeedbackItem, FriendActivity } from '../data/types'
import { addDays } from '../lib/time'
import { OwnerPage } from './OwnerPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = '2026-12-07'

function repoFor(owner: boolean, friends: FriendActivity[] = [], feedback: FeedbackItem[] = []): Repo {
  return {
    ...createLocalRepo('owner-test', 'UTC'),
    isOwner: async () => owner,
    listFriendsActivity: async () => friends,
    listFeedback: async () => feedback,
  }
}

function contextFor(repo: Repo): AppContextValue {
  return {
    repo,
    userId: 'owner-test',
    profile: { id: 'owner-test', displayName: 'Owner', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '' },
    today: TODAY,
    refreshProfile: async () => {},
    notify: () => {},
  }
}

describe('OwnerPage', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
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
        <AppContext.Provider value={contextFor(repo)}>
          <OwnerPage />
        </AppContext.Provider>,
      )
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('tells anyone who is not the owner that the page is not for them', async () => {
    await render(repoFor(false, [{ displayName: 'Asha', lastActiveDay: TODAY, stepsLast7: 3, daysActiveLast7: 2, xp: 40 }]))
    expect(container.textContent).toContain('only for the app owner')
    expect(container.textContent).not.toContain('Asha')
  })

  it('shows each friend as a summary of counts', async () => {
    await render(
      repoFor(true, [
        { displayName: 'Asha', lastActiveDay: addDays(TODAY, -1), stepsLast7: 4, daysActiveLast7: 3, xp: 70 },
        { displayName: 'Ben', lastActiveDay: null, stepsLast7: 0, daysActiveLast7: 0, xp: 0 },
      ]),
    )
    expect(container.textContent).toContain('Asha')
    expect(container.textContent).toContain('Last active yesterday · 4 steps · 3 of 7 days · 70 XP')
    expect(container.textContent).toContain('Last active never finished a step')
  })

  it('shows feedback with the page it came from', async () => {
    await render(
      repoFor(
        true,
        [],
        [{ createdAt: '2026-12-06T10:00:00Z', displayName: 'Asha', page: '/goals', body: 'Please add dark mode' }],
      ),
    )
    expect(container.textContent).toContain('Please add dark mode')
    expect(container.textContent).toContain('from /goals')
  })

  it('says plainly that it shows counts only, not goal, step or note text', async () => {
    // The friends summary has no field for goal or step text, so there is nothing to show.
    await render(repoFor(true, [{ displayName: 'Asha', lastActiveDay: TODAY, stepsLast7: 1, daysActiveLast7: 1, xp: 10 }]))
    expect(container.textContent).toContain('It never shows goal, step or note text.')
  })
})
