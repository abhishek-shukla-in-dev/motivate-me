import { act, useContext } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hideGuide, isGuideHidden } from '../lib/guideDismissal'
import { AuthProvider } from './AuthProvider'
import { AuthContext, type AuthContextValue } from './authContext'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('AuthProvider sign-out', () => {
  let root: Root
  let container: HTMLDivElement
  let auth: AuthContextValue | null = null

  function Capture() {
    auth = useContext(AuthContext)
    return null
  }

  beforeEach(() => {
    sessionStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('clears the hidden starting guide so it returns at the next login', async () => {
    await act(async () => {
      root.render(
        <AuthProvider>
          <Capture />
        </AuthProvider>,
      )
    })
    hideGuide('someone')
    expect(isGuideHidden('someone')).toBe(true)

    await act(async () => {
      await auth!.signOut()
    })
    expect(isGuideHidden('someone')).toBe(false)
  })
})
