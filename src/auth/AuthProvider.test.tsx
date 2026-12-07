import type { Session } from '@supabase/supabase-js'
import { act, useContext } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../domain/actions'
import { hideGuide, isGuideHidden } from '../lib/guideDismissal'
import { AuthProvider } from './AuthProvider'
import { AuthContext, type AuthContextValue } from './authContext'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** What the mocked supabase module hands to AuthProvider. Each test sets it up. */
const backend = vi.hoisted(() => ({ configured: false, client: null as unknown }))

vi.mock('../lib/supabase', () => ({
  get isSupabaseConfigured() {
    return backend.configured
  },
  get supabase() {
    return backend.client
  },
}))

type AuthEvent = (event: string, session: Session | null) => void

/** A stand-in for supabase.auth that records calls and lets a test push sign-in changes. */
function fakeAuthClient(initial: { session: Session | null; error?: { code?: string; message: string } | null }) {
  let notify: AuthEvent | null = null
  const unsubscribe = vi.fn()
  let resolveSession: (() => void) | null = null
  const auth = {
    getSession: vi.fn(
      () =>
        new Promise<{ data: { session: Session | null } }>((resolve) => {
          resolveSession = () => resolve({ data: { session: initial.session } })
        }),
    ),
    onAuthStateChange: vi.fn((callback: AuthEvent) => {
      notify = callback
      return { data: { subscription: { unsubscribe } } }
    }),
    signInWithOtp: vi.fn(async () => ({ error: initial.error ?? null })),
    signInWithOAuth: vi.fn(async () => ({ error: initial.error ?? null })),
    signOut: vi.fn(async () => ({ error: null })),
  }
  return {
    client: { auth },
    auth,
    unsubscribe,
    /** Lets the pending getSession() finish. */
    finishSessionLookup: () => resolveSession?.(),
    /** Pretends Supabase reported a sign-in or sign-out. */
    emit: (event: string, session: Session | null) => notify?.(event, session),
  }
}

function sessionFor(userId: string): Session {
  return { user: { id: userId } } as unknown as Session
}

describe('AuthProvider', () => {
  let root: Root
  let container: HTMLDivElement
  let auth: AuthContextValue | null

  function Capture() {
    auth = useContext(AuthContext)
    return null
  }

  async function mount() {
    await act(async () => {
      root.render(
        <AuthProvider>
          <Capture />
        </AuthProvider>,
      )
    })
  }

  function current(): AuthContextValue {
    if (!auth) throw new Error('The provider has not rendered yet.')
    return auth
  }

  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    backend.configured = false
    backend.client = null
    auth = null
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  describe('on this device only (no Supabase)', () => {
    it('is signed in at once, with a person id that is remembered between visits', async () => {
      await mount()
      const first = current()
      expect(first).toMatchObject({ mode: 'local', status: 'signed_in' })
      expect(first.userId).toMatch(/^[0-9a-f-]{36}$/)
      expect(localStorage.getItem('motivate-me:local-user')).toBe(first.userId)

      act(() => root.unmount())
      root = createRoot(container)
      await mount()
      expect(current().userId).toBe(first.userId)
    })

    it('says sign-in is not set up when someone tries to sign in', async () => {
      await mount()
      await expect(current().sendMagicLink('me@example.com')).rejects.toThrow('Sign-in is not configured for this build.')
      await expect(current().signInWithGoogle()).rejects.toThrow('Sign-in is not configured for this build.')
    })

    it('clears the hidden starting guide on sign-out so it returns at the next login', async () => {
      await mount()
      hideGuide('someone')
      expect(isGuideHidden('someone')).toBe(true)

      await act(async () => {
        await current().signOut()
      })
      expect(isGuideHidden('someone')).toBe(false)
    })
  })

  describe('with Supabase', () => {
    function useSupabase(initial: Parameters<typeof fakeAuthClient>[0] = { session: null }) {
      const fake = fakeAuthClient(initial)
      backend.configured = true
      backend.client = fake.client
      return fake
    }

    describe('knowing who is signed in', () => {
      it('waits for the stored session, then reports signed out when there is none', async () => {
        const fake = useSupabase({ session: null })
        await mount()
        expect(current()).toMatchObject({ mode: 'supabase', status: 'loading', userId: null })

        await act(async () => fake.finishSessionLookup())
        expect(current()).toMatchObject({ status: 'signed_out', userId: null })
      })

      it('reports signed in with the person id when a session is stored', async () => {
        const fake = useSupabase({ session: sessionFor('person-1') })
        await mount()
        await act(async () => fake.finishSessionLookup())
        expect(current()).toMatchObject({ status: 'signed_in', userId: 'person-1' })
      })

      it('follows sign-in and sign-out as Supabase reports them', async () => {
        const fake = useSupabase({ session: null })
        await mount()
        await act(async () => fake.finishSessionLookup())

        await act(async () => fake.emit('SIGNED_IN', sessionFor('person-2')))
        expect(current()).toMatchObject({ status: 'signed_in', userId: 'person-2' })

        await act(async () => fake.emit('SIGNED_OUT', null))
        expect(current()).toMatchObject({ status: 'signed_out', userId: null })
      })

      it('ends loading when a change arrives before the stored session does', async () => {
        const fake = useSupabase({ session: null })
        await mount()
        await act(async () => fake.emit('SIGNED_IN', sessionFor('early')))
        expect(current()).toMatchObject({ status: 'signed_in', userId: 'early' })
      })

      it('stops listening when it goes away, and a session lookup that finishes late does no harm', async () => {
        const fake = useSupabase({ session: sessionFor('late') })
        await mount()
        act(() => root.unmount())
        expect(fake.unsubscribe).toHaveBeenCalledTimes(1)

        // Nothing is mounted any more, so finishing now must not try to update anything.
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
        await act(async () => fake.finishSessionLookup())
        expect(errors).not.toHaveBeenCalled()
        root = createRoot(container)
      })
    })

    describe('email link', () => {
      it('asks Supabase to send the link, coming back to this site', async () => {
        const fake = useSupabase()
        await mount()
        await current().sendMagicLink('me@example.com')
        expect(fake.auth.signInWithOtp).toHaveBeenCalledWith({
          email: 'me@example.com',
          options: { emailRedirectTo: window.location.origin },
        })
      })

      it('explains that email links are only for the admin', async () => {
        useSupabase({ session: null, error: { code: 'email_address_not_authorized', message: 'raw' } })
        await mount()
        const failure = await current().sendMagicLink('me@example.com').catch((e: unknown) => e)
        expect(failure).toBeInstanceOf(UserError)
        expect((failure as Error).message).toBe(
          'Email links are only available to the admin. Please use "Continue with Google".',
        )
      })

      it('explains the email limit has been reached', async () => {
        useSupabase({ session: null, error: { code: 'over_email_send_rate_limit', message: 'raw' } })
        await mount()
        const failure = await current().sendMagicLink('me@example.com').catch((e: unknown) => e)
        expect(failure).toBeInstanceOf(UserError)
        expect((failure as Error).message).toBe(
          'Too many sign-in emails right now. Please use "Continue with Google" instead.',
        )
      })

      it('passes on any other failure as an ordinary error (it is not shown to people as is)', async () => {
        useSupabase({ session: null, error: { code: 'unexpected_failure', message: 'Mail server down' } })
        await mount()
        const failure = await current().sendMagicLink('me@example.com').catch((e: unknown) => e)
        expect(failure).toBeInstanceOf(Error)
        expect(failure).not.toBeInstanceOf(UserError)
        expect((failure as Error).message).toBe('Mail server down')
      })
    })

    describe('Google', () => {
      it('starts the redirect with the account chooser forced and a return to this site', async () => {
        const fake = useSupabase()
        await mount()
        await current().signInWithGoogle()
        expect(fake.auth.signInWithOAuth).toHaveBeenCalledWith({
          provider: 'google',
          options: {
            redirectTo: window.location.origin,
            queryParams: { prompt: 'select_account' },
          },
        })
      })

      it('fails with the reason when the redirect could not start', async () => {
        useSupabase({ session: null, error: { message: 'Provider disabled' } })
        await mount()
        await expect(current().signInWithGoogle()).rejects.toThrow('Provider disabled')
      })
    })

    describe('signing out', () => {
      it('signs out of Supabase and brings the starting guide back', async () => {
        const fake = useSupabase({ session: sessionFor('person-1') })
        await mount()
        hideGuide('person-1')

        await act(async () => {
          await current().signOut()
        })

        expect(fake.auth.signOut).toHaveBeenCalledTimes(1)
        expect(isGuideHidden('person-1')).toBe(false)
      })
    })
  })
})
