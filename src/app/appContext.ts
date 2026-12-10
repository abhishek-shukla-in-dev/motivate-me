import { createContext, useContext } from 'react'
import type { Repo } from '../data/repo'
import type { AppNotification, AppSettings, NewNotification, Profile } from '../data/types'
import type { DayKey } from '../lib/time'

/** A button shown beside a message, such as Undo. Runs once, then the message goes away. */
export interface NotifyAction {
  label: string
  run: () => unknown
}

export interface AppContextValue {
  repo: Repo
  userId: string
  profile: Profile
  /** Today's calendar day in the user's timezone. */
  today: DayKey
  /** The owner's switches. Defaults until the first load. */
  settings: AppSettings
  refreshProfile: () => Promise<void>
  refreshSettings: () => Promise<void>
  /** Shows a short, polite status message. An optional action (for example Undo) stays a little longer. */
  notify: (message: string, action?: NotifyAction) => void
  /** Persistent in-app notifications, newest first. */
  notifications: AppNotification[]
  unreadCount: number
  /** Persists a new in-app notification and updates the bell immediately. Never throws on failure. */
  pushNotification: (input: NewNotification) => Promise<void>
  refreshNotifications: () => Promise<void>
  markNotificationRead: (id: string) => Promise<void>
  markAllNotificationsRead: () => Promise<void>
  clearNotifications: () => Promise<void>
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
