import { createContext, useContext } from 'react'

export interface AuthContextValue {
  mode: 'supabase' | 'local'
  status: 'loading' | 'signed_out' | 'signed_in'
  userId: string | null
  sendMagicLink: (email: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
