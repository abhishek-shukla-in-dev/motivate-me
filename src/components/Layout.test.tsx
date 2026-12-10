import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { Announcement } from '../data/types'
import { loadDismissedAnnouncements } from '../lib/announcements'
import { mountPage, type Mounted } from '../test/pageHarness'
import { Layout } from './Layout'

const DISMISSED_KEY = 'motivate-me:dismissed-announcements'

const news = (id: number, body = `News ${id}`): Announcement => ({ id, body, endsAt: null })

describe('Layout', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    localStorage.removeItem(DISMISSED_KEY)
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  async function open(
    overrides: Partial<Repo> = {},
    options: { mode?: 'local' | 'supabase'; route?: string; signOut?: () => Promise<void> } = {},
  ) {
    const base = createLocalRepo('layout-test', 'UTC')
    const repo: Repo = { ...base, ...overrides }
    page = await mountPage(<Layout />, {
      repo,
      fresh: false,
      route: options.route,
      auth: { mode: options.mode ?? 'local', ...(options.signOut ? { signOut: options.signOut } : {}) },
    })
    return page
  }

  const links = (view: Mounted) => [...view.container.querySelectorAll('nav a')].map((a) => a.textContent)

  describe('navigation', () => {
    it('links to every page, with a skip link and the privacy page in the footer', async () => {
      const view = await open()

      expect(links(view)).toEqual(['Today', 'Goals', 'Challenges', 'Recap', 'Wall', 'Favorites', 'Profile'])
      expect(view.get('a[href="#main"]').textContent).toBe('Skip to content')
      expect(view.get('main#main')).not.toBeNull()
      expect(view.get('header a[href="/help"]').getAttribute('aria-label')).toBe('Help')
      expect(view.get('footer a[href="/about"]').textContent).toBe('About')
      expect(view.get('footer a[href="/about"]').getAttribute('target')).toBe('_blank')
      expect(view.get('footer a[href="/help"]').textContent).toBe('Help')
      expect(view.get('footer a[href="/privacy"]').getAttribute('target')).toBe('_blank')
    })

    it('marks the current page, and only that one', async () => {
      const view = await open({}, { route: '/goals' })

      const current = [...view.container.querySelectorAll('nav a[aria-current="page"]')].map((a) => a.textContent)
      expect(current).toEqual(['Goals'])
    })

    it('marks Today only on the home page, not on every page', async () => {
      const home = await open({}, { route: '/' })
      expect([...home.container.querySelectorAll('nav a[aria-current="page"]')].map((a) => a.textContent)).toEqual([
        'Today',
      ])
    })

    it('always shows XP in the header', async () => {
      const view = await open({}, { route: '/wall' })
      expect(view.get('header').textContent).toContain('0 XP')
    })
  })

  describe('the Admin link', () => {
    it('is added for the owner', async () => {
      const view = await open({ isOwner: async () => true })
      expect(links(view)).toContain('Admin')
      expect(view.get('nav a[href="/owner"]')).not.toBeNull()
    })

    it('is not shown to anyone else', async () => {
      const view = await open({ isOwner: async () => false })
      expect(links(view)).not.toContain('Admin')
    })

    it('is not shown when the check fails, for example offline', async () => {
      const view = await open({ isOwner: () => Promise.reject(new Error('offline')) })
      expect(links(view)).not.toContain('Admin')
      expect(links(view)).toHaveLength(7)
    })
  })

  describe('signing out', () => {
    it('has no sign-out button without an account', async () => {
      const view = await open({}, { mode: 'local' })
      expect(view.hasButton('Sign out')).toBe(false)
    })

    it('signs out from the header when there is an account', async () => {
      const signOut = vi.fn(async () => {})
      const view = await open({}, { mode: 'supabase', signOut })

      await view.click(view.button('Sign out'))

      expect(signOut).toHaveBeenCalledTimes(1)
    })
  })

  describe('the announcement banner', () => {
    it('shows nothing when there is no announcement', async () => {
      const view = await open({ listLiveAnnouncements: async () => [] })
      expect(view.query('[role="status"]')).toBeNull()
    })

    it('shows the first live announcement it is given', async () => {
      const view = await open({ listLiveAnnouncements: async () => [news(2, 'Newest'), news(1, 'Older')] })
      expect(view.get('[role="status"]').textContent).toContain('Newest')
      expect(view.text()).not.toContain('Older')
    })

    it('goes away when dismissed, shows the next one, and is remembered in this browser', async () => {
      const view = await open({ listLiveAnnouncements: async () => [news(2, 'Newest'), news(1, 'Older')] })

      await view.click(view.button('Dismiss'))
      expect(view.get('[role="status"]').textContent).toContain('Older')
      await view.click(view.button('Dismiss'))

      expect(view.query('[role="status"]')).toBeNull()
      expect([...loadDismissedAnnouncements()].sort()).toEqual([1, 2])
    })

    it('stays away for something already dismissed on this device', async () => {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify([7]))
      const view = await open({ listLiveAnnouncements: async () => [news(7)] })
      expect(view.query('[role="status"]')).toBeNull()
    })

    it('still closes when this browser will not let anything be saved', async () => {
      const view = await open({ listLiveAnnouncements: async () => [news(5, 'Hello')] })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError')
      })

      await view.click(view.button('Dismiss'))

      expect(view.query('[role="status"]')).toBeNull()
    })

    it('shows no banner when announcements cannot be loaded', async () => {
      const view = await open({ listLiveAnnouncements: () => Promise.reject(new Error('offline')) })
      expect(view.query('[role="status"]')).toBeNull()
      expect(links(view)).toHaveLength(7)
    })

    it('starts without a banner when the saved list is unreadable', async () => {
      localStorage.setItem(DISMISSED_KEY, 'not json')
      const view = await open({ listLiveAnnouncements: async () => [news(3)] })
      expect(view.get('[role="status"]').textContent).toContain('News 3')
    })
  })
})
