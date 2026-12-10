import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { DEFAULT_SETTINGS, type AppSettings } from '../data/types'
import { dayKeyFor, detectTimezone } from '../lib/time'
import { AppProvider } from './AppProvider'
import { useApp, type NotifyAction } from './appContext'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  nextRepo: null as unknown,
  createSupabaseRepo: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  get supabase() {
    return mocks.client
  },
}))
vi.mock('../data/supabaseRepo', () => ({ createSupabaseRepo: mocks.createSupabaseRepo }))
vi.mock('../data/localRepo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/localRepo')>()
  return {
    ...actual,
    createLocalRepo: (userId: string, timezone: string) =>
      (mocks.nextRepo as Repo | null) ?? actual.createLocalRepo(userId, timezone),
  }
})

const REMINDER_KEY = 'motivate-me:reminder'
const DEVICE_TZ = detectTimezone()
const GENERIC = 'Something went wrong. Please try again.'

/** Shows what the provider gives its children, and lets a test send messages through notify. */
let seen: ReturnType<typeof useApp> | null = null
function Probe() {
  const app = useApp()
  useEffect(() => {
    seen = app
  })
  return (
    <p id="probe">
      today={app.today} wall={String(app.settings.wallEnabled)} limit={app.settings.aiDailyGlobalLimit}
    </p>
  )
}

describe('AppProvider', () => {
  let root: Root | undefined
  let container: HTMLDivElement | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    localStorage.removeItem(REMINDER_KEY)
    mocks.client = null
    mocks.nextRepo = null
    mocks.createSupabaseRepo.mockReset()
    seen = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    container?.remove()
    root = undefined
    container = undefined
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  async function mount(auth: Partial<AuthContextValue> = {}) {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const value: AuthContextValue = {
      mode: 'local',
      status: 'signed_in',
      userId: 'provider-test',
      userEmail: null,
      signInWithGoogle: async () => {},
      signOut: async () => {},
      ...auth,
    }
    await act(async () => {
      root!.render(
        <AuthContext.Provider value={value}>
          <AppProvider>
            <Probe />
          </AppProvider>
        </AuthContext.Provider>,
      )
    })
    await settle()
  }

  const text = () => container!.textContent ?? ''
  const toast = () => container!.querySelector('[role="status"]')!
  const advance = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms)
    })
  const notify = (message: string, action?: NotifyAction) =>
    act(async () => {
      seen!.notify(message, action)
    })

  function repoWith(overrides: Partial<Repo>): Repo {
    return Object.assign(Object.create(createLocalRepo('provider-test', DEVICE_TZ)) as Repo, overrides)
  }

  describe('loading', () => {
    it('shows the app once the profile is ready', async () => {
      await mount()
      expect(container!.querySelector('#probe')).not.toBeNull()
      expect(text()).not.toContain('Loading your day...')
      expect(seen!.userId).toBe('provider-test')
      expect(seen!.profile.timezone).toBe(DEVICE_TZ)
      expect(seen!.today).toBe(dayKeyFor(new Date(), DEVICE_TZ))
    })

    it('says it is loading while there is nobody signed in', async () => {
      await mount({ userId: null, status: 'signed_out' })
      expect(text()).toContain('Loading your day...')
      expect(container!.querySelector('#probe')).toBeNull()
    })

    it('stores the device timezone when the saved one is different', async () => {
      const other = DEVICE_TZ === 'Pacific/Kiritimati' ? 'Pacific/Pago_Pago' : 'Pacific/Kiritimati'
      mocks.nextRepo = createLocalRepo('provider-test', other)
      await mount()
      expect(seen!.profile.timezone).toBe(DEVICE_TZ)
    })

    it('shows a plain error instead of the app when the profile cannot be loaded', async () => {
      mocks.nextRepo = repoWith({ getProfile: () => Promise.reject(new Error('database is down')) })
      await mount()
      const alert = container!.querySelector('[role="alert"]')
      expect(alert?.textContent).toBe(GENERIC)
      expect(container!.querySelector('#probe')).toBeNull()
    })

    it('uses the owner’s switches once they load', async () => {
      const settings: AppSettings = { wallEnabled: false, stepIdeasEnabled: false, aiDailyGlobalLimit: 5 }
      mocks.nextRepo = repoWith({ getSettings: async () => settings })
      await mount()
      expect(text()).toContain('wall=false')
      expect(text()).toContain('limit=5')
    })

    it('keeps the default switches when they cannot be loaded', async () => {
      mocks.nextRepo = repoWith({ getSettings: () => Promise.reject(new Error('offline')) })
      await mount()
      expect(container!.querySelector('#probe')).not.toBeNull()
      expect(text()).toContain(`wall=${DEFAULT_SETTINGS.wallEnabled}`)
      expect(text()).toContain(`limit=${DEFAULT_SETTINGS.aiDailyGlobalLimit}`)
    })

    it('reloads the profile and the switches when a page asks', async () => {
      const getProfile = vi.fn(createLocalRepo('provider-test', DEVICE_TZ).getProfile)
      const getSettings = vi.fn(async () => ({ ...DEFAULT_SETTINGS }))
      mocks.nextRepo = repoWith({ getProfile, getSettings })
      await mount()
      const before = { profile: getProfile.mock.calls.length, settings: getSettings.mock.calls.length }

      await act(async () => {
        await seen!.refreshProfile()
        await seen!.refreshSettings()
      })

      expect(getProfile.mock.calls.length).toBe(before.profile + 1)
      expect(getSettings.mock.calls.length).toBe(before.settings + 1)
    })
  })

  describe('which data store it uses', () => {
    it('uses the browser’s own storage in local mode', async () => {
      await mount()
      expect(mocks.createSupabaseRepo).not.toHaveBeenCalled()
      expect(container!.querySelector('#probe')).not.toBeNull()
    })

    it('uses Supabase for a signed-in person in Supabase mode', async () => {
      const client = { fake: true }
      mocks.client = client
      mocks.createSupabaseRepo.mockReturnValue(createLocalRepo('provider-test', DEVICE_TZ))
      await mount({ mode: 'supabase' })
      expect(mocks.createSupabaseRepo).toHaveBeenCalledWith(client, 'provider-test')
    })

    it('falls back to local storage when Supabase mode has no client', async () => {
      mocks.client = null
      await mount({ mode: 'supabase' })
      expect(mocks.createSupabaseRepo).not.toHaveBeenCalled()
      expect(container!.querySelector('#probe')).not.toBeNull()
    })
  })

  describe('messages', () => {
    beforeEach(() => {
      // Keep real setTimeout so waiting for the page to settle still works.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    })

    async function mountWithFakeTimers() {
      vi.useRealTimers()
      await mount()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    }

    it('shows a message politely, and removes it after 3.5 seconds', async () => {
      await mountWithFakeTimers()
      expect(toast().getAttribute('aria-live')).toBe('polite')
      expect(toast().textContent).toBe('')

      await notify('Saved.')
      expect(toast().textContent).toBe('Saved.')
      expect(toast().querySelector('button')).toBeNull()

      await advance(3499)
      expect(toast().textContent).toBe('Saved.')
      await advance(1)
      expect(toast().textContent).toBe('')
    })

    it('keeps a message with an action for 10 seconds', async () => {
      await mountWithFakeTimers()

      await notify('Let go of one step.', { label: 'Undo', run: vi.fn() })
      await advance(3500)
      expect(toast().textContent).toContain('Let go of one step.')
      await advance(6499)
      expect(toast().textContent).toContain('Undo')
      await advance(1)
      expect(toast().textContent).toBe('')
    })

    it('comes before the page in the document, so Undo is early in the Tab order', async () => {
      await mountWithFakeTimers()
      const region = toast()
      const probe = container!.querySelector('#probe')!
      expect(region.compareDocumentPosition(probe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('stays while the pointer is on it and restarts the clock when the pointer leaves', async () => {
      await mountWithFakeTimers()
      await notify('Let go of one step.', { label: 'Undo', run: vi.fn() })
      const bubble = toast().firstElementChild!

      await act(async () => {
        bubble.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      })
      await advance(60_000)
      expect(toast().textContent).toContain('Undo')

      await act(async () => {
        bubble.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
      })
      await advance(9999)
      expect(toast().textContent).toContain('Undo')
      await advance(1)
      expect(toast().textContent).toBe('')
    })

    it('stays while the Undo button has keyboard focus and goes after focus leaves', async () => {
      await mountWithFakeTimers()
      await notify('Let go of one step.', { label: 'Undo', run: vi.fn() })
      const button = toast().querySelector('button')!

      await act(async () => button.focus())
      await advance(60_000)
      expect(toast().textContent).toContain('Undo')

      await act(async () => button.blur())
      await advance(10_000)
      expect(toast().textContent).toBe('')
    })

    it('starts a newer message on a fresh clock even if the old one was being held', async () => {
      await mountWithFakeTimers()
      await notify('First.', { label: 'Undo', run: vi.fn() })
      await act(async () => toast().querySelector('button')!.focus())
      await advance(5)

      await notify('Second.')
      await advance(3500)
      expect(toast().textContent).toBe('')
    })

    it('runs the action once and closes the message when Undo is pressed', async () => {
      await mountWithFakeTimers()
      const run = vi.fn()

      await notify('Let go of one step.', { label: 'Undo', run })
      const button = toast().querySelector('button')!
      expect(button.textContent).toBe('Undo')
      await act(async () => button.click())

      expect(run).toHaveBeenCalledTimes(1)
      expect(toast().textContent).toBe('')
      await advance(10_000)
      expect(run).toHaveBeenCalledTimes(1)
    })

    it('waits for an action that returns a promise without breaking when it fails', async () => {
      await mountWithFakeTimers()
      const run = vi.fn(async () => {})

      await notify('Moved.', { label: 'Undo', run })
      await act(async () => toast().querySelector('button')!.click())

      expect(run).toHaveBeenCalledTimes(1)
      expect(toast().textContent).toBe('')
    })

    it('replaces a message with a newer one and restarts the clock', async () => {
      await mountWithFakeTimers()

      await notify('First.')
      await advance(3000)
      await advance(5) // a different timestamp, so the new message gets its own timer
      await notify('Second.')
      await advance(3000)
      expect(toast().textContent).toBe('Second.')
      await advance(500)
      expect(toast().textContent).toBe('')
    })

    it('replaces an Undo message with a plain one that goes sooner', async () => {
      await mountWithFakeTimers()

      await notify('With Undo.', { label: 'Undo', run: vi.fn() })
      await advance(5)
      await notify('Plain.')
      expect(toast().querySelector('button')).toBeNull()
      await advance(3500)
      expect(toast().textContent).toBe('')
    })
  })

  describe('the date', () => {
    it('moves to the next day when the clock passes midnight while the app is open', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date('2026-12-07T12:00:00Z'))
      await mount()
      const first = dayKeyFor(new Date(), DEVICE_TZ)
      expect(seen!.today).toBe(first)

      vi.setSystemTime(new Date('2026-12-09T12:00:00Z'))
      await advance(60_000)

      expect(seen!.today).toBe(dayKeyFor(new Date(), DEVICE_TZ))
      expect(seen!.today).not.toBe(first)
    })
  })

  describe('the daily reminder', () => {
    class FakeNotification {
      static permission = 'granted'
      static shown: Array<{ title: string; body?: string }> = []
      constructor(title: string, options?: { body?: string }) {
        FakeNotification.shown.push({ title, body: options?.body })
      }
    }

    beforeEach(() => {
      FakeNotification.permission = 'granted'
      FakeNotification.shown = []
    })

    const setReminder = (settings: Record<string, unknown>) =>
      localStorage.setItem(REMINDER_KEY, JSON.stringify(settings))
    const stored = () => JSON.parse(localStorage.getItem(REMINDER_KEY) ?? '{}') as { lastFiredDay?: string }

    it('stays quiet when reminders are off', async () => {
      vi.stubGlobal('Notification', FakeNotification)
      setReminder({ enabled: false, time: '00:00' })
      await mount()
      expect(toast().textContent).toBe('')
      expect(FakeNotification.shown).toEqual([])
    })

    it('stays quiet before the chosen time', async () => {
      vi.stubGlobal('Notification', FakeNotification)
      setReminder({ enabled: true, time: '23:59' })
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(new Date().setHours(0, 0, 0, 0) + 60_000))
      await mount()
      expect(toast().textContent).toBe('')
      expect(FakeNotification.shown).toEqual([])
    })

    it('tells the person once a day, with a desktop notice when allowed', async () => {
      vi.stubGlobal('Notification', FakeNotification)
      setReminder({ enabled: true, time: '00:00' })
      await mount()

      expect(toast().textContent).toBe('Your Daily Boost is ready.')
      expect(FakeNotification.shown).toEqual([
        { title: 'Motivate Me', body: 'Your Daily Boost is ready. Take one tiny step.' },
      ])
      expect(stored().lastFiredDay).toBe(dayKeyFor(new Date(), DEVICE_TZ))
    })

    it('does not tell them again the same day', async () => {
      vi.stubGlobal('Notification', FakeNotification)
      setReminder({ enabled: true, time: '00:00', lastFiredDay: dayKeyFor(new Date(), DEVICE_TZ) })
      await mount()
      expect(toast().textContent).toBe('')
      expect(FakeNotification.shown).toEqual([])
    })

    it('checks again every minute and fires when the time arrives', async () => {
      vi.stubGlobal('Notification', FakeNotification)
      const day = dayKeyFor(new Date(), DEVICE_TZ)
      // A reminder time later today than the (faked) start, so the first check stays quiet.
      setReminder({ enabled: true, time: '23:59' })
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date(`${day}T00:30:00`))
      await mount()
      expect(FakeNotification.shown).toEqual([])

      vi.setSystemTime(new Date(`${day}T23:58:30`))
      await advance(60_000)

      expect(toast().textContent).toBe('Your Daily Boost is ready.')
      expect(FakeNotification.shown).toHaveLength(1)
    })

    it('still shows the message when desktop notices are not allowed', async () => {
      FakeNotification.permission = 'denied'
      vi.stubGlobal('Notification', FakeNotification)
      setReminder({ enabled: true, time: '00:00' })
      await mount()

      expect(toast().textContent).toBe('Your Daily Boost is ready.')
      expect(FakeNotification.shown).toEqual([])
    })

    it('still shows the message in a browser with no notifications at all', async () => {
      vi.stubGlobal('Notification', undefined)
      setReminder({ enabled: true, time: '00:00' })
      await mount()
      expect(toast().textContent).toBe('Your Daily Boost is ready.')
    })
  })

  describe('in-app notifications', () => {
    it('loads notifications, pushes new ones, marks one or all read, clears them, and refreshes on window focus', async () => {
      const repo = createLocalRepo('local-user', DEVICE_TZ)
      await repo.addNotification({ kind: 'goal_added', title: 'Initial goal', href: '/goals' })
      mocks.nextRepo = repo
      await mount()

      expect(seen!.notifications).toHaveLength(1)
      expect(seen!.unreadCount).toBe(1)

      await act(async () => {
        await seen!.pushNotification({ kind: 'step_completed', title: 'Step completed', body: 'Walk', href: '/' })
      })
      expect(seen!.notifications).toHaveLength(2)
      expect(seen!.unreadCount).toBe(2)

      const firstId = seen!.notifications[0].id
      await act(async () => {
        await seen!.markNotificationRead(firstId)
      })
      expect(seen!.unreadCount).toBe(1)

      await act(async () => {
        await seen!.markAllNotificationsRead()
      })
      expect(seen!.unreadCount).toBe(0)

      // External write (e.g. buddy cheer) appears on window focus.
      await repo.addNotification({ kind: 'buddy_cheered', title: 'Sam sent you a cheer', href: '/' })
      await act(async () => {
        window.dispatchEvent(new Event('focus'))
      })
      await settle()
      expect(seen!.unreadCount).toBe(1)

      await act(async () => {
        await seen!.clearNotifications()
      })
      expect(seen!.notifications).toEqual([])
      expect(seen!.unreadCount).toBe(0)
    })

    it('keeps going quietly when boot load, refresh, or push fails, and surfaces read/clear errors via toast', async () => {
      const base = createLocalRepo('local-user', DEVICE_TZ)
      const seed = await base.addNotification({ kind: 'wall_posted', title: 'Posted' })
      let failList = true
      mocks.nextRepo = {
        ...base,
        listNotifications: async () => {
          if (failList) throw new Error('offline')
          return [seed]
        },
        addNotification: async () => {
          throw new Error('write failed')
        },
        markNotificationRead: async () => {
          throw new Error('mark failed')
        },
        markAllNotificationsRead: async () => {
          throw new Error('mark all failed')
        },
        clearNotifications: async () => {
          throw new Error('clear failed')
        },
      }
      await mount()
      expect(seen!.notifications).toEqual([])

      // Push failure is swallowed silently.
      await act(async () => {
        await seen!.pushNotification({ kind: 'step_added', title: 'Added' })
      })
      expect(toast().textContent).toBe('')

      // Refresh failure is swallowed silently; next refresh recovers.
      await act(async () => {
        await seen!.refreshNotifications()
      })
      failList = false
      await act(async () => {
        await seen!.refreshNotifications()
      })
      expect(seen!.notifications).toHaveLength(1)

      await act(async () => {
        await seen!.markNotificationRead(seed.id)
      })
      expect(toast().textContent).toBe(GENERIC)
      expect(seen!.notifications[0].readAt).toBeNull()

      await act(async () => {
        await seen!.markAllNotificationsRead()
      })
      expect(toast().textContent).toBe(GENERIC)

      await act(async () => {
        await seen!.clearNotifications()
      })
      expect(toast().textContent).toBe(GENERIC)
      expect(seen!.notifications).toHaveLength(1)
    })
  })
})
