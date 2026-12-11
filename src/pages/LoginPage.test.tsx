import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { LoginPage } from './LoginPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    mode: 'supabase',
    status: 'signed_out',
    userId: null,
    userEmail: null,
    signInWithGoogle: vi.fn().mockResolvedValue(undefined),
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

  it('offers Google sign-in as the only sign-in method', async () => {
    const auth = makeAuth()
    await render(auth)

    expect(container.querySelector('input[type="email"]')).toBeNull()
    expect(container.textContent).not.toContain('email link')

    await act(async () => {
      findButton('Sign In with Google').click()
    })

    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1)
  })

  it('shows a generic message and re-enables the button when Google sign-in fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const signInWithGoogle = vi.fn().mockRejectedValue(new Error('provider is not enabled'))
    await render(makeAuth({ signInWithGoogle }))

    await act(async () => {
      findButton('Sign In with Google').click()
    })

    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Something went wrong. Please try again.')
    expect(findButton('Sign In with Google').disabled).toBe(false)
  })

  it('links to About, Help, and Privacy and data in the footer', async () => {
    await render(makeAuth())

    const links = [...container.querySelectorAll('footer a')].map((a) => ({
      text: a.textContent,
      href: a.getAttribute('href'),
      target: a.getAttribute('target'),
    }))
    expect(links).toEqual([
      { text: 'About', href: '/about', target: '_blank' },
      { text: 'Help', href: '/help', target: '_blank' },
      { text: 'Privacy and data', href: '/privacy', target: '_blank' },
    ])
  })
})
