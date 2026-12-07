import { createContext, useContext } from 'react'
import type { Repo } from '../data/repo'
import type { AppSettings, Profile } from '../data/types'
import type { DayKey } from '../lib/time'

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
  /** Shows a short, polite status message. */
  notify: (message: string) => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
