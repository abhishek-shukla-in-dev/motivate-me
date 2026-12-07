import { createContext, useContext } from 'react'

export interface AuthContextValue {
  mode: 'supabase' | 'local'
  status: 'loading' | 'signed_out' | 'signed_in'
  userId: string | null
  /** Starts the Google sign-in redirect. Resolves only if the redirect could not start. */
  signInWithGoogle: () => Promise<void>
  /** Email sign-in link. Supabase only delivers these to the project owner's team. */
  sendMagicLink: (email: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
