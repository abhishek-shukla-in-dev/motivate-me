import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { UserError } from '../domain/actions'
import { LoginPage } from './LoginPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    mode: 'supabase',
    status: 'signed_out',
    userId: null,
    signInWithGoogle: vi.fn().mockResolvedValue(undefined),
    sendMagicLink: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

describe('LoginPage', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  async function render(auth: AuthContextValue) {
    await act(async () => {
      root.render(
        <AuthContext.Provider value={auth}>
          <LoginPage />
        </AuthContext.Provider>,
      )
    })
  }

  function findButton(label: string): HTMLButtonElement {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === label)
    if (!button) throw new Error(`No button labelled "${label}"`)
    return button
  }

  async function submitEmail(value: string) {
    const input = container.querySelector<HTMLInputElement>('#email')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      findButton('Send sign-in link').click()
    })
  }

  it('offers Google sign-in as the main action', async () => {
    const auth = makeAuth()
    await render(auth)

    await act(async () => {
      findButton('Continue with Google').click()
    })

    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1)
  })

  it('keeps the email link available as an owner-only fallback', async () => {
    await render(makeAuth())
    expect(container.textContent).toContain('Admin sign-in with an email link')
    expect(container.textContent).toContain('Everyone else should use Google')
  })

  it('shows a friendly message when the email is not allowed', async () => {
    const sendMagicLink = vi
      .fn()
      .mockRejectedValue(new UserError('Email links are only available to the admin. Please use "Continue with Google".'))
    await render(makeAuth({ sendMagicLink }))

    await submitEmail('friend@example.com')

    expect(sendMagicLink).toHaveBeenCalledWith('friend@example.com')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('only available to the admin')
  })

  it('tells the admin to check their email once the link is sent, and hides the sign-in options', async () => {
    const sendMagicLink = vi.fn().mockResolvedValue(undefined)
    await render(makeAuth({ sendMagicLink }))

    await submitEmail('owner@example.com')

    expect(sendMagicLink).toHaveBeenCalledWith('owner@example.com')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Check your email for a sign-in link.')
    expect(container.textContent).not.toContain('Continue with Google')
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('shows a generic message and re-enables the button when Google sign-in fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const signInWithGoogle = vi.fn().mockRejectedValue(new Error('provider is not enabled'))
    await render(makeAuth({ signInWithGoogle }))

    await act(async () => {
      findButton('Continue with Google').click()
    })

    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Something went wrong. Please try again.')
    expect(findButton('Continue with Google').disabled).toBe(false)
  })
})
