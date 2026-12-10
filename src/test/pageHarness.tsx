import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppContext, type AppContextValue, type NotifyAction } from '../app/appContext'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { AppNotification, AppSettings, Profile } from '../data/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Renders a page the way the app does: inside the app and auth contexts and a router, on top
 * of a real local repo (or one you pass in). Gives back small helpers to find, click and type,
 * and the messages the page showed, so a test reads like a person using the page.
 */
export interface MountOptions {
  repo?: Repo
  userId?: string
  timezone?: string
  today?: string
  settings?: Partial<AppSettings>
  /** Replaces parts of the auth context, such as `mode` or `signOut`. */
  auth?: Partial<AuthContextValue>
  /** Replaces parts of the app context, such as `notify` or `refreshProfile`. */
  app?: Partial<AppContextValue>
  route?: string
  /** Set to false to keep the repo's existing data (default clears local storage first). */
  fresh?: boolean
}

export interface Mounted {
  container: HTMLDivElement
  repo: Repo
  /** Every message passed to notify, in order. */
  messages: string[]
  /** Every action (such as Undo) passed to notify, in order. */
  undos: NotifyAction[]
  /** Counts of how often the page asked for a refresh. */
  refreshes: { profile: number; settings: number }
  /** The auth context the page sees. Its functions are spies you can inspect. */
  auth: AuthContextValue
  text(): string
  /** The first element matching a CSS selector. Throws if there is none. */
  get<T extends Element = HTMLElement>(selector: string): T
  query<T extends Element = HTMLElement>(selector: string): T | null
  /** The button (or link) whose text contains the given text or matches the pattern. */
  button(label: string | RegExp): HTMLElement
  hasButton(label: string | RegExp): boolean
  click(target: Element): Promise<void>
  /** Types into an input, textarea or select, the way a person would. */
  type(target: Element, value: string): Promise<void>
  submit(form: Element): Promise<void>
  /** Lets pending promises and effects finish. */
  settle(): Promise<void>
  /** Runs something that updates the page (such as an Undo) inside act, then lets it finish. */
  act(work: () => Promise<unknown> | unknown): Promise<void>
  /** Moves fake timers forward. Call vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }) first. */
  advance(milliseconds: number): Promise<void>
  /** Draws the page again, for example after changing the repo behind it. */
  redraw(): Promise<void>
  unmount(): void
}

export const TEST_TODAY = '2026-12-07'

export async function mountPage(page: ReactElement, options: MountOptions = {}): Promise<Mounted> {
  if (options.fresh !== false) localStorage.removeItem(LOCAL_STORAGE_KEY)

  const userId = options.userId ?? 'page-test'
  const repo = options.repo ?? createLocalRepo(userId, options.timezone ?? 'UTC')
  const messages: string[] = []
  const undos: NotifyAction[] = []
  const refreshes = { profile: 0, settings: 0 }
  let profile: Profile = await repo.getProfile()
  let notifications: AppNotification[] = await repo.listNotifications()
  let settings: AppSettings = {
    wallEnabled: true,
    stepIdeasEnabled: true,
    aiDailyGlobalLimit: 200,
    ...options.settings,
  }

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  const auth: AuthContextValue = {
    mode: 'local',
    status: 'signed_in',
    userId,
    userEmail: null,
    signInWithGoogle: async () => {},
    signOut: async () => {},
    ...options.auth,
  }

  function tree(): ReactElement {
    const app: AppContextValue = {
      repo,
      userId,
      profile,
      today: options.today ?? TEST_TODAY,
      settings,
      refreshProfile: async () => {
        refreshes.profile += 1
        profile = await repo.getProfile()
        root.render(tree())
      },
      refreshSettings: async () => {
        refreshes.settings += 1
        settings = await repo.getSettings()
        root.render(tree())
      },
      notify: (message, action) => {
        messages.push(message)
        if (action) undos.push(action)
      },
      notifications,
      unreadCount: notifications.filter((n) => n.readAt === null).length,
      pushNotification: async (input) => {
        await repo.addNotification(input)
        notifications = await repo.listNotifications()
        root.render(tree())
      },
      refreshNotifications: async () => {
        notifications = await repo.listNotifications()
        root.render(tree())
      },
      markNotificationRead: async (id) => {
        await repo.markNotificationRead(id)
        notifications = await repo.listNotifications()
        root.render(tree())
      },
      markAllNotificationsRead: async () => {
        await repo.markAllNotificationsRead()
        notifications = await repo.listNotifications()
        root.render(tree())
      },
      clearNotifications: async () => {
        await repo.clearNotifications()
        notifications = []
        root.render(tree())
      },
      ...options.app,
    }
    return (
      <MemoryRouter initialEntries={[options.route ?? '/']}>
        <AuthContext.Provider value={auth}>
          <AppContext.Provider value={app}>{page}</AppContext.Provider>
        </AuthContext.Provider>
      </MemoryRouter>
    )
  }

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  async function redraw() {
    await act(async () => {
      root.render(tree())
    })
    await settle()
  }

  function matches(element: Element, label: string | RegExp): boolean {
    const content = (element.textContent ?? '').replace(/\s+/g, ' ').trim()
    const aria = element.getAttribute('aria-label') ?? ''
    return typeof label === 'string'
      ? content.includes(label) || aria.includes(label)
      : label.test(content) || label.test(aria)
  }

  function candidates(): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>('button, a, [role="button"], [role="switch"]'))
  }

  function query<T extends Element = HTMLElement>(selector: string): T | null {
    return container.querySelector<T>(selector)
  }

  const mounted: Mounted = {
    container,
    repo,
    messages,
    undos,
    refreshes,
    auth,
    text: () => (container.textContent ?? '').replace(/\s+/g, ' ').trim(),
    query,
    get<T extends Element = HTMLElement>(selector: string): T {
      const found = query<T>(selector)
      if (!found) throw new Error(`Nothing matches "${selector}". The page shows: ${mounted.text().slice(0, 300)}`)
      return found
    },
    button(label) {
      const found = candidates().find((el) => matches(el, label))
      if (!found) {
        const names = candidates().map((el) => (el.textContent ?? '').trim() || el.getAttribute('aria-label'))
        throw new Error(`No button "${String(label)}". Buttons on the page: ${names.join(' | ')}`)
      }
      return found
    },
    hasButton: (label) => candidates().some((el) => matches(el, label)),
    async click(target) {
      await act(async () => {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
      await settle()
    },
    async type(target, value) {
      await act(async () => {
        const proto = Object.getPrototypeOf(target) as object
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
        if (!setter) throw new Error('That element has no value to type into.')
        setter.call(target, value)
        const kind = target instanceof HTMLSelectElement ? 'change' : 'input'
        target.dispatchEvent(new Event(kind, { bubbles: true }))
      })
    },
    async submit(form) {
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      await settle()
    },
    settle,
    async act(work) {
      await act(async () => {
        await work()
      })
      await settle()
    },
    async advance(milliseconds) {
      await act(async () => {
        vi.advanceTimersByTime(milliseconds)
      })
    },
    redraw,
    unmount() {
      act(() => root.unmount())
      container.remove()
    },
  }

  await redraw()
  return mounted
}
