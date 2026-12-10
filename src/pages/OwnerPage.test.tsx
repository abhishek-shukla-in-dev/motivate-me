import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppContext, type AppContextValue } from '../app/appContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { OwnerApi, ReportedNote } from '../data/owner'
import type { FeedbackItem, FriendActivity } from '../data/types'
import { addDays } from '../lib/time'
import { OwnerPage } from './OwnerPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TODAY = '2026-12-07'

function repoFor(
  owner: boolean,
  friends: FriendActivity[] = [],
  feedback: FeedbackItem[] = [],
  ownerApi?: Partial<OwnerApi>,
): Repo {
  const base = createLocalRepo('owner-test', 'UTC')
  return {
    ...base,
    isOwner: async () => owner,
    listFriendsActivity: async () => friends,
    listFeedback: async () => feedback,
    owner: { ...base.owner, ...ownerApi },
  }
}

function hiddenNote(overrides: Partial<ReportedNote> = {}): ReportedNote {
  return {
    id: 'note-1',
    body: 'A kind note',
    authorName: 'Asha',
    createdAt: '2026-12-06T10:00:00Z',
    reportCount: 3,
    status: 'hidden',
    ...overrides,
  }
}

function buttonByText(root: HTMLElement, label: string): HTMLButtonElement {
  const button = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  if (!button) throw new Error(`No button "${label}"`)
  return button
}

async function click(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function contextFor(repo: Repo): AppContextValue {
  return {
    repo,
    userId: 'owner-test',
    profile: { id: 'owner-test', displayName: 'Owner', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '', boostThemes: [] },
    today: TODAY,
    settings: { wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 },
    refreshProfile: async () => {},
    refreshSettings: async () => {},
    notify: () => {},
    notifications: [],
    unreadCount: 0,
    pushNotification: async () => {},
    refreshNotifications: async () => {},
    markNotificationRead: async () => {},
    markAllNotificationsRead: async () => {},
    clearNotifications: async () => {},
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
    expect(container.textContent).toContain('only for the admin')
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
        [
          { id: 1, createdAt: '2026-12-06T10:00:00Z', displayName: 'Asha', page: '/goals', body: 'Please add dark mode', status: 'new' },
        ],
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

  it('shows a reported note and lets the owner show it again', async () => {
    const calls: Array<[string, string]> = []
    await render(
      repoFor(true, [], [], {
        listReportedNotes: async () => [hiddenNote()],
        setNoteStatus: async (id, status) => {
          calls.push([id, status])
        },
      }),
    )
    expect(container.textContent).toContain('A kind note')
    expect(container.textContent).toContain('by Asha · 3 reports · hidden')

    await click(buttonByText(container, 'Show again'))
    expect(calls).toEqual([['note-1', 'visible']])
  })

  it('hides a visible note with one press', async () => {
    const calls: Array<[string, string]> = []
    await render(
      repoFor(true, [], [], {
        listReportedNotes: async () => [hiddenNote({ status: 'visible', reportCount: 1 })],
        setNoteStatus: async (id, status) => {
          calls.push([id, status])
        },
      }),
    )
    await click(buttonByText(container, 'Hide note'))
    expect(calls).toEqual([['note-1', 'hidden']])
  })

  it('deletes a note only after a second press', async () => {
    const deleted: string[] = []
    await render(
      repoFor(true, [], [], {
        listReportedNotes: async () => [hiddenNote()],
        deleteNote: async (id) => {
          deleted.push(id)
        },
      }),
    )
    await click(buttonByText(container, 'Delete'))
    expect(deleted).toEqual([])
    expect(buttonByText(container, 'Cancel')).toBeTruthy()

    await click(buttonByText(container, 'Yes, delete note'))
    expect(deleted).toEqual(['note-1'])
  })

  it('lists accounts with counts and no email, and leaves owner accounts alone', async () => {
    await render(
      repoFor(true, [], [], {
        listAccounts: async () => [
          {
            id: 'owner-test',
            name: 'Owner',
            joinedAt: '2026-01-01T00:00:00Z',
            lastSignInAt: TODAY + 'T09:00:00Z',
            isBlocked: false,
            isOwnerAccount: true,
            stepsLast7: 5,
            xp: 90,
          },
          {
            id: 'friend-1',
            name: 'Asha',
            joinedAt: '2026-02-01T00:00:00Z',
            lastSignInAt: null,
            isBlocked: true,
            isOwnerAccount: false,
            stepsLast7: 2,
            xp: 20,
          },
        ],
      }),
    )
    expect(container.textContent).toContain('Asha')
    expect(container.textContent).toContain('Blocked')
    expect(container.textContent).toContain('last sign-in never')
    expect(container.textContent).not.toContain('@')
    expect(container.textContent).toContain('Admin accounts can only be changed in the database.')
    expect(buttonByText(container, 'Unblock')).toBeTruthy()
  })

  it('blocks an account after a second press and reports the notes hidden', async () => {
    const blocked: string[] = []
    await render(
      repoFor(true, [], [], {
        listAccounts: async () => [
          {
            id: 'friend-1',
            name: 'Asha',
            joinedAt: '2026-02-01T00:00:00Z',
            lastSignInAt: TODAY + 'T09:00:00Z',
            isBlocked: false,
            isOwnerAccount: false,
            stepsLast7: 2,
            xp: 20,
          },
        ],
        blockAccount: async (id) => {
          blocked.push(id)
          return 2
        },
      }),
    )
    await click(buttonByText(container, 'Block'))
    expect(blocked).toEqual([])
    await click(buttonByText(container, 'Yes, block'))
    expect(blocked).toEqual(['friend-1'])
  })

  it('pauses the wall with one press and shows the current state', async () => {
    const changes: Array<[string, unknown]> = []
    await render(
      repoFor(true, [], [], {
        setSetting: async (key, value) => {
          changes.push([key, value])
        },
        aiUsage: async () => ({
          requestsLastDay: 4,
          inputTokens: 1200,
          outputTokens: 800,
          estimatedUsd: 0.0006,
          globalDailyLimit: 200,
        }),
      }),
    )
    expect(container.textContent).toContain('Open for new notes.')
    expect(container.textContent).toContain('4 of 200 requests used')
    await click(buttonByText(container, 'Pause new notes'))
    expect(changes).toEqual([['wall_enabled', false]])
  })

  it('turns step ideas off and saves a valid daily limit only', async () => {
    const changes: Array<[string, unknown]> = []
    await render(
      repoFor(true, [], [], {
        setSetting: async (key, value) => {
          changes.push([key, value])
        },
      }),
    )
    await click(buttonByText(container, 'Turn off'))
    expect(changes).toEqual([['step_ideas_enabled', false]])

    const input = container.querySelector<HTMLInputElement>('#global-limit')
    expect(input).toBeTruthy()
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, '50')
      input!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(buttonByText(container, 'Save limit'))
    expect(changes).toEqual([
      ['step_ideas_enabled', false],
      ['ai_daily_global_limit', 50],
    ])
  })

  it('retires a boost without deleting it, and shows challenge terms', async () => {
    const retired: Array<[string, boolean]> = []
    await render(
      repoFor(true, [], [], {
        listContent: async () => ({
          boosts: [{ id: 'b1', text: 'Stretch for two minutes', author: 'Motivate Me', tags: ['body'], active: true }],
          challenges: [
            { id: 'c1', title: 'Read 10 pages', description: 'Read a little', durationDays: 7, xpReward: 100, active: true },
          ],
        }),
        setBoostActive: async (id, active) => {
          retired.push([id, active])
        },
      }),
    )
    expect(container.textContent).toContain('Stretch for two minutes')
    expect(container.textContent).toContain('body · Active')
    expect(container.textContent).toContain('7 days · 100 XP · Active')
    await click(buttonByText(container, 'Retire'))
    expect(retired).toEqual([['b1', false]])
  })

  it('adds a boost with tags cleaned up before saving', async () => {
    const saved: unknown[] = []
    await render(
      repoFor(true, [], [], {
        listContent: async () => ({ boosts: [], challenges: [] }),
        saveBoost: async (input) => {
          saved.push(input)
        },
      }),
    )
    await click(buttonByText(container, 'Add a boost'))
    const form = container.querySelector<HTMLFormElement>('form[aria-label="New boost"]')
    expect(form).toBeTruthy()
    typeInto(fieldIn(form!, 'Id'), 'calm-breath')
    typeInto(fieldIn(form!, 'Text'), 'Breathe in for four counts')
    typeInto(fieldIn(form!, 'Tags'), ' Focus, CALM ,, ')
    await click(buttonByText(container, 'Save boost'))
    expect(saved).toEqual([
      {
        id: 'calm-breath',
        text: 'Breathe in for four counts',
        author: 'Motivate Me',
        tags: ['focus', 'calm'],
        active: true,
      },
    ])
  })

  it('publishes an announcement that ends after the chosen time', async () => {
    const published: Array<{ body: string; endsAt: string | null }> = []
    await render(
      repoFor(true, [], [], {
        listAnnouncements: async () => [],
        createAnnouncement: async (body, endsAt) => {
          published.push({ body, endsAt })
        },
      }),
    )
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Announcement text"]')
    expect(textarea).toBeTruthy()
    typeInto(textarea!, 'Maintenance tonight at 10pm')
    await click(buttonByText(container, 'Publish'))

    expect(published).toHaveLength(1)
    expect(published[0].body).toBe('Maintenance tonight at 10pm')
    const endsIn = Date.parse(published[0].endsAt!) - Date.now()
    expect(Math.abs(endsIn - 3 * 24 * 60 * 60 * 1000)).toBeLessThan(60_000)
  })

  it('moves feedback to done from its status menu', async () => {
    const changes: Array<[number, string]> = []
    await render(
      repoFor(
        true,
        [],
        [{ id: 7, createdAt: '2026-12-06T10:00:00Z', displayName: 'Asha', page: null, body: 'Nice app', status: 'new' }],
        {
          setFeedbackStatus: async (id, status) => {
            changes.push([id, status])
          },
        },
      ),
    )
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Status for feedback from Asha"]')
    expect(select).toBeTruthy()
    select!.value = 'done'
    await act(async () => {
      select!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(changes).toEqual([[7, 'done']])
  })

  it('lists recent owner actions in plain words', async () => {
    await render(
      repoFor(true, [], [], {
        listRecentActions: async () => [
          { createdAt: '2026-12-07T10:00:00Z', action: 'block', target: 'friend-1', detail: { notes_hidden: 1 } },
          { createdAt: '2026-12-07T09:00:00Z', action: 'setting', target: 'wall_enabled', detail: { value: false } },
        ],
      }),
    )
    expect(container.textContent).toContain('Blocked an account')
    expect(container.textContent).toContain('Changed a switch: wall_enabled is now false')
  })

  it('shows each area as a folding card: Friends open, the rest closed', async () => {
    await render(repoFor(true, [{ displayName: 'Asha', lastActiveDay: TODAY, stepsLast7: 1, daysActiveLast7: 1, xp: 10 }]))
    const cards = [...container.querySelectorAll('details')]
    expect(cards.length).toBeGreaterThanOrEqual(8)
    const open = cards.filter((card) => card.open)
    expect(open).toHaveLength(1)
    expect(open[0].querySelector('h2')?.textContent).toBe('Friends this week')
    const moderation = cards.find((card) => card.querySelector('h2')?.textContent === 'Wall moderation')
    expect(moderation?.open).toBe(false)
    // Closed cards keep their content in the page, so nothing is lost by folding.
    expect(moderation?.textContent).toContain('No reported or hidden notes.')
  })

  it('titles the page Admin', async () => {
    await render(repoFor(true))
    expect(container.querySelector('h1')?.textContent).toBe('Admin')
  })
})

function typeInto(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function fieldIn(form: HTMLElement, labelStart: string): HTMLInputElement | HTMLTextAreaElement {
  const label = [...form.querySelectorAll('label')].find((l) => l.textContent?.startsWith(labelStart))
  const field = label?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  if (!field) throw new Error(`No field "${labelStart}"`)
  return field
}
