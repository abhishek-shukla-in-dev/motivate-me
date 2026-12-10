import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { AppNotification } from '../data/types'
import { mountPage, type Mounted } from '../test/pageHarness'
import { NotificationBell } from './NotificationBell'

describe('NotificationBell', () => {
  let view: Mounted | undefined

  afterEach(() => {
    view?.unmount()
    view = undefined
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.restoreAllMocks()
  })

  it('shows the empty state when there are no notifications, and closes on Escape and outside click', async () => {
    view = await mountPage(<NotificationBell />)

    const bell = view.button('Notifications')
    expect(bell.getAttribute('aria-label')).toBe('Notifications')
    expect(bell.getAttribute('aria-expanded')).toBe('false')
    expect(view.query('#notifications-panel')).toBeNull()

    await view.click(bell)
    expect(bell.getAttribute('aria-expanded')).toBe('true')
    expect(view.get('#notifications-panel').textContent).toContain("You're all caught up.")

    // Escape closes and returns focus to the bell.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(view.query('#notifications-panel')).toBeNull()
    expect(document.activeElement).toBe(bell)

    // Reopen and click outside to close.
    await view.click(bell)
    expect(view.query('#notifications-panel')).not.toBeNull()
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(view.query('#notifications-panel')).toBeNull()
  })

  it('shows unread count, marks individual and all items read, and clears all with confirmation', async () => {
    const repo = createLocalRepo('bell-test', 'UTC')
    await repo.addNotification({ kind: 'goal_added', title: 'Goal created', body: 'Write draft', href: '/goals' })
    await repo.addNotification({ kind: 'step_completed', title: 'Step completed (+10 XP)', body: 'Write 100 words', href: '/' })

    view = await mountPage(<NotificationBell />, { repo, fresh: false })
    expect(view.button(/Notifications/).getAttribute('aria-label')).toBe('Notifications, 2 unread')

    await view.click(view.button(/Notifications/))
    expect(view.text()).toContain('2 unread')
    expect(view.text()).toContain('Write draft')
    expect(view.text()).toContain('Write 100 words')

    // Mark one item read directly.
    await view.click(view.button('Mark read: Step completed (+10 XP)'))
    expect(view.button(/Notifications/).getAttribute('aria-label')).toBe('Notifications, 1 unread')

    // Mark all read.
    await view.click(view.button('Mark all read'))
    expect(view.button(/Notifications/).getAttribute('aria-label')).toBe('Notifications')
    expect(view.hasButton('Mark all read')).toBe(false)

    // Clear all requires confirmation.
    await view.click(view.button('Clear all'))
    expect(view.hasButton('Yes, clear all')).toBe(true)
    await view.click(view.button('Yes, clear all'))
    expect(view.text()).toContain("You're all caught up.")
  })

  it('marks an item read, closes the panel, and navigates when clicking a notification', async () => {
    const repo = createLocalRepo('bell-nav', 'UTC')
    await repo.addNotification({ kind: 'goal_added', title: 'Goal created', body: 'Run 5k', href: '/goals' })

    view = await mountPage(
      <>
        <NotificationBell />
        <Routes>
          <Route path="/" element={<p id="route">Home route</p>} />
          <Route path="/goals" element={<p id="route">Goals route</p>} />
        </Routes>
      </>,
      { repo, fresh: false, route: '/' },
    )

    expect(view.get('#route').textContent).toBe('Home route')
    await view.click(view.button(/Notifications/))
    await view.click(view.button('Goal created'))

    expect(view.query('#notifications-panel')).toBeNull()
    expect(view.get('#route').textContent).toBe('Goals route')
    expect(view.button(/Notifications/).getAttribute('aria-label')).toBe('Notifications')
  })

  it('caps the visible badge at 99+ and handles notifications without body or href', async () => {
    const many: AppNotification[] = Array.from({ length: 100 }, (_, i) => ({
      id: `n-${i}`,
      kind: 'step_added',
      title: `Step ${i}`,
      body: null,
      href: null,
      readAt: null,
      createdAt: new Date().toISOString(),
    }))
    const markNotificationRead = vi.fn(async () => {})
    const refreshNotifications = vi.fn(async () => {})

    view = await mountPage(<NotificationBell />, {
      app: {
        notifications: many,
        unreadCount: 100,
        markNotificationRead,
        refreshNotifications,
      },
    })

    const bell = view.button(/Notifications/)
    expect(bell.getAttribute('aria-label')).toBe('Notifications, 99+ unread')
    expect(bell.textContent).toContain('99+')

    await view.click(bell)
    expect(refreshNotifications).toHaveBeenCalledTimes(1)
    await view.click(view.button('Step 0'))
    expect(markNotificationRead).toHaveBeenCalledWith('n-0')
    expect(view.query('#notifications-panel')).toBeNull()
  })
})
