import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/authContext'
import { createLocalRepo } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { createSupabaseRepo } from '../data/supabaseRepo'
import { DEFAULT_SETTINGS, type AppNotification, type AppSettings, type NewNotification, type Profile } from '../data/types'
import { MAX_NOTIFICATIONS } from '../domain/notifications'
import { friendlyError } from '../lib/errors'
import { supabase } from '../lib/supabase'
import { loadReminderSettings, saveReminderSettings, shouldFireReminder } from '../lib/reminders'
import { dayKeyFor, detectTimezone } from '../lib/time'
import { AppContext, type AppContextValue, type NotifyAction } from './appContext'

const TOAST_MS = 3500
/** Long enough to find Undo with the keyboard, read it and press it. */
const ACTION_TOAST_MS = 10_000

export function AppProvider({ children }: { children: ReactNode }) {
  const { mode, userId } = useAuth()

  const repo: Repo | null = useMemo(() => {
    if (!userId) return null
    if (mode === 'supabase' && supabase) return createSupabaseRepo(supabase, userId)
    return createLocalRepo(userId, detectTimezone())
  }, [mode, userId])

  const [profile, setProfile] = useState<Profile | null>(null)
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const [toast, setToast] = useState<{ id: number; message: string; action?: NotifyAction } | null>(null)

  // While the pointer or keyboard focus is on the message, it stays. It starts its clock again on leaving.
  const [toastHeld, setToastHeld] = useState(false)

  const notify = useCallback((message: string, action?: NotifyAction) => {
    setToast({ id: Date.now(), message, action })
    setToastHeld(false)
  }, [])

  // Keep "today" fresh once a minute.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast || toastHeld) return
    const timer = window.setTimeout(() => setToast(null), toast.action ? ACTION_TOAST_MS : TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [toast, toastHeld])

  // Load the profile and capture the device timezone.
  useEffect(() => {
    if (!repo) return
    let cancelled = false
    ;(async () => {
      try {
        let loaded = await repo.getProfile()
        const device = detectTimezone()
        if (loaded.timezone !== device) {
          loaded = await repo.updateProfile({ timezone: device })
        }
        if (!cancelled) setProfile(loaded)
      } catch (error) {
        if (!cancelled) setLoadError(friendlyError(error))
      }
      // Switches are optional for the UI: if they fail, the defaults apply and the server still enforces them.
      try {
        const loadedSettings = await repo.getSettings()
        if (!cancelled) setSettings(loadedSettings)
      } catch {
        // Keep the defaults.
      }
      // In-app notifications are optional on boot: if they fail, start empty and retry on open or focus.
      try {
        const loadedNotifications = await repo.listNotifications()
        if (!cancelled) setNotifications(loadedNotifications)
      } catch {
        // Keep empty list.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [repo])

  const refreshProfile = useCallback(async () => {
    if (!repo) return
    setProfile(await repo.getProfile())
  }, [repo])

  const refreshSettings = useCallback(async () => {
    if (!repo) return
    setSettings(await repo.getSettings())
  }, [repo])

  const refreshNotifications = useCallback(async () => {
    if (!repo) return
    try {
      setNotifications(await repo.listNotifications())
    } catch {
      // Keep current list on transient failures.
    }
  }, [repo])

  // Refresh notifications when returning to the tab so cross-device updates and buddy cheers appear.
  useEffect(() => {
    if (!repo) return
    const onFocus = () => {
      void refreshNotifications()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [repo, refreshNotifications])

  const pushNotification = useCallback(
    async (input: NewNotification) => {
      if (!repo) return
      try {
        const created = await repo.addNotification(input)
        setNotifications((prev) => [created, ...prev.filter((n) => n.id !== created.id)].slice(0, MAX_NOTIFICATIONS))
      } catch {
        // Recording an in-app notification must never block the primary user action.
      }
    },
    [repo],
  )

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!repo) return
      const nowIso = new Date().toISOString()
      setNotifications((prev) => prev.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: nowIso } : n)))
      try {
        await repo.markNotificationRead(id)
      } catch (error) {
        notify(friendlyError(error))
        await refreshNotifications()
      }
    },
    [repo, notify, refreshNotifications],
  )

  const markAllNotificationsRead = useCallback(async () => {
    if (!repo) return
    const nowIso = new Date().toISOString()
    setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })))
    try {
      await repo.markAllNotificationsRead()
    } catch (error) {
      notify(friendlyError(error))
      await refreshNotifications()
    }
  }, [repo, notify, refreshNotifications])

  const clearNotifications = useCallback(async () => {
    if (!repo) return
    setNotifications([])
    try {
      await repo.clearNotifications()
    } catch (error) {
      notify(friendlyError(error))
      await refreshNotifications()
    }
  }, [repo, notify, refreshNotifications])

  const unreadCount = useMemo(() => notifications.filter((n) => n.readAt === null).length, [notifications])

  const timezone = profile?.timezone ?? detectTimezone()
  const today = dayKeyFor(now, timezone)

  const value = useMemo<AppContextValue | null>(() => {
    if (!repo || !userId || !profile) return null
    return {
      repo,
      userId,
      profile,
      settings,
      today,
      refreshProfile,
      refreshSettings,
      notify,
      notifications,
      unreadCount,
      pushNotification,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
    }
  }, [
    repo,
    userId,
    profile,
    settings,
    today,
    refreshProfile,
    refreshSettings,
    notify,
    notifications,
    unreadCount,
    pushNotification,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  ])

  if (loadError) {
    return <p role="alert" className="p-6 text-center text-rose-700">{loadError}</p>
  }
  if (!value) {
    return <p className="p-6 text-center text-slate-600">Loading your day...</p>
  }

  return (
    <AppContext.Provider value={value}>
      <ReminderWatcher timezone={timezone} notify={notify} />
      {/*
        The message comes before the page in reading and Tab order, so a keyboard user
        reaches Undo in one or two presses instead of tabbing through the whole page.
        It is fixed to the bottom of the screen, so it still looks the same.
      */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            onMouseEnter={() => setToastHeld(true)}
            onMouseLeave={() => setToastHeld(false)}
            onFocus={() => setToastHeld(true)}
            onBlur={() => setToastHeld(false)}
            className="pointer-events-auto flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg"
          >
            <p>{toast.message}</p>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  const { run } = toast.action!
                  setToast(null)
                  setToastHeld(false)
                  void run()
                }}
                className="font-semibold text-indigo-200 underline underline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
      {children}
    </AppContext.Provider>
  )
}

/**
 * Fires the daily reminder while the app is open. Checks run on a timer, not
 * inside the effect body, so state updates never happen synchronously in render.
 */
function ReminderWatcher({ timezone, notify }: { timezone: string; notify: (message: string) => void }) {
  useEffect(() => {
    function check() {
      const settings = loadReminderSettings()
      const current = new Date()
      const day = dayKeyFor(current, timezone)
      if (!shouldFireReminder(settings, current, timezone, day)) return

      saveReminderSettings({ ...settings, lastFiredDay: day })
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Motivate Me', { body: 'Your Daily Boost is ready. Take one tiny step.' })
      }
      notify('Your Daily Boost is ready.')
    }

    // First check runs on the next tick, then every minute.
    const first = window.setTimeout(check, 0)
    const timer = window.setInterval(check, 60_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [timezone, notify])

  return null
}
