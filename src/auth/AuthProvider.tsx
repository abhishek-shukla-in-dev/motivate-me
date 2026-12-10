import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { resetFirstChecklists } from '../lib/firstChecklist'
import { resetHiddenGuides } from '../lib/guideDismissal'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { AuthContext, type AuthContextValue } from './authContext'

const LOCAL_USER_KEY = 'motivate-me:local-user'

function getOrCreateLocalUserId(): string {
  let id = localStorage.getItem(LOCAL_USER_KEY)
  if (!id) {
    id = globalThis.crypto.randomUUID()
    localStorage.setItem(LOCAL_USER_KEY, id)
  }
  return id
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const mode: AuthContextValue['mode'] = isSupabaseConfigured ? 'supabase' : 'local'
  const [session, setSession] = useState<Session | null>(null)
  const [sessionStatus, setSessionStatus] = useState<'loading' | 'ready'>(
    mode === 'supabase' ? 'loading' : 'ready',
  )
  const [localUserId] = useState<string | null>(() =>
    mode === 'local' ? getOrCreateLocalUserId() : null,
  )

  useEffect(() => {
    if (!supabase) return
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setSessionStatus('ready')
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setSessionStatus('ready')
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Sign-in is not configured for this build.')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        // Signing out does not sign out of Google, so force the account chooser.
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) throw new Error(error.message)
  }, [])

  const signOut = useCallback(async () => {
    // The starting guide and the first-step checklist come back at the next login.
    resetHiddenGuides()
    resetFirstChecklists()
    if (supabase) await supabase.auth.signOut()
  }, [])

  const value = useMemo<AuthContextValue>(() => {
    if (mode === 'local') {
      return {
        mode,
        status: 'signed_in',
        userId: localUserId,
        userEmail: null,
        signInWithGoogle,
        signOut,
      }
    }
    const status =
      sessionStatus === 'loading' ? 'loading' : session ? 'signed_in' : 'signed_out'
    return {
      mode,
      status,
      userId: session?.user.id ?? null,
      userEmail: session?.user.email ?? null,
      signInWithGoogle,
      signOut,
    }
  }, [mode, localUserId, session, sessionStatus, signInWithGoogle, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
