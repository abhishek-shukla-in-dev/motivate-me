import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppContext, type AppContextValue } from '../app/appContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { enrollInChallenge } from '../domain/actions'
import { ChallengesPage } from './ChallengesPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = '2026-12-07'

function contextFor(repo: Repo, messages: string[]): AppContextValue {
  return {
    repo,
    userId: 'challenges-test',
    profile: { id: 'challenges-test', displayName: 'Friend', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '', boostThemes: [] },
    today: TODAY,
    settings: { wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 },
    refreshProfile: async () => {},
    refreshSettings: async () => {},
    notify: (message: string) => {
      messages.push(message)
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

function typeInto(el: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('ChallengesPage', () => {
  let root: Root
  let container: HTMLDivElement
  let repo: Repo
  let messages: string[]

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    repo = createLocalRepo('challenges-test', 'UTC')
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
          <ChallengesPage />
        </AppContext.Provider>,
      )
    })
    await settle()
  }

  async function click(element: HTMLElement) {
    await act(async () => {
      element.click()
    })
    await settle()
  }

  function buttons(label: string | RegExp): HTMLButtonElement[] {
    return [...container.querySelectorAll('button')].filter((b) => {
      const text = b.textContent?.trim() ?? ''
      return typeof label === 'string' ? text === label : label.test(text)
    })
  }

  function button(label: string | RegExp): HTMLButtonElement {
    const found = buttons(label)[0]
    if (!found) throw new Error(`No button ${String(label)}`)
    return found
  }

  const joinButtons = () => buttons(/^(Join challenge|Take it on again)$/)

  it('has no Refresh button', async () => {
    await render()
    expect(buttons('Refresh')).toHaveLength(0)
  })

  it('shows three challenges to start with and reveals three more each time', async () => {
    await render()
    expect(joinButtons()).toHaveLength(3)
    expect(container.textContent).toContain('Show 3 more (13 not shown)')

    await click(button(/^Show 3 more/))
    expect(joinButtons()).toHaveLength(6)

    while (buttons(/^Show .* more/).length > 0) {
      await click(buttons(/^Show .* more/)[0])
    }
    expect(joinButtons()).toHaveLength(16)
  })

  it('describes challenges by their length, not only as seven-day runs', async () => {
    await render()
    expect(container.textContent).toContain('Challenges run for one to three weeks')
    expect(container.textContent).not.toMatch(/seven-day/i)
    expect(container.textContent).not.toContain('runs for seven days')
  })

  it('joins a challenge and moves it to Your challenges', async () => {
    await render()
    await click(joinButtons()[0])
    expect(container.textContent).toContain('Your challenges (1 of 3)')
    expect((await repo.listEnrollments()).filter((e) => e.status === 'active')).toHaveLength(1)
    // The joined one leaves the list to choose from.
    expect(joinButtons()).toHaveLength(3)
    expect(container.textContent).toContain('Show 3 more (12 not shown)')
  })

  it('turns off every Join button at three active challenges and says why', async () => {
    await enrollInChallenge(repo, 'read-10', TODAY)
    await enrollInChallenge(repo, 'walk-20', TODAY)
    await enrollInChallenge(repo, 'gratitude-1', TODAY)
    await render()
    expect(container.textContent).toContain('Your challenges (3 of 3)')
    expect(container.textContent).toContain('the most at one time')
    expect(joinButtons().length).toBeGreaterThan(0)
    expect(joinButtons().every((b) => b.disabled)).toBe(true)
  })

  it('asks for an optional note only after Check in is chosen', async () => {
    await enrollInChallenge(repo, 'read-10', TODAY)
    await render()
    expect(container.querySelector('textarea')).toBeNull()

    await click(button('Check in for today'))
    const textarea = container.querySelector('textarea')
    expect(textarea).not.toBeNull()
    expect(container.textContent).toContain('Check-in note')
    expect(container.textContent).toContain('optional')
  })

  it('saves the note with the check-in and shows it afterwards', async () => {
    await enrollInChallenge(repo, 'read-10', TODAY)
    await render()
    await click(button('Check in for today'))
    await act(async () => {
      typeInto(container.querySelector('textarea')!, 'Read two chapters')
    })
    await click(button('Check in'))

    const checkins = await repo.listCheckins()
    expect(checkins).toHaveLength(1)
    expect(checkins[0].note).toBe('Read two chapters')
    expect(messages).toContain('Checked in. +15 XP')
    expect(container.querySelector('textarea')).toBeNull()
    expect(button('Checked in today').disabled).toBe(true)
    expect(container.textContent).toContain('Your check-in notes (1)')
    expect(container.textContent).toContain('Day 1: Read two chapters')
  })

  it('checks in without a note when the box is left empty', async () => {
    await enrollInChallenge(repo, 'read-10', TODAY)
    await render()
    await click(button('Check in for today'))
    await click(button('Check in'))

    const checkins = await repo.listCheckins()
    expect(checkins).toHaveLength(1)
    expect(checkins[0].note).toBeUndefined()
    expect(container.textContent).not.toContain('Your check-in notes')
  })

  it('cancels without checking in', async () => {
    await enrollInChallenge(repo, 'read-10', TODAY)
    await render()
    await click(button('Check in for today'))
    await click(button('Cancel'))
    expect(container.querySelector('textarea')).toBeNull()
    expect(await repo.listCheckins()).toHaveLength(0)
  })
})
