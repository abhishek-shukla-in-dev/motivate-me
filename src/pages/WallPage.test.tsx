import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppContext, type AppContextValue } from '../app/appContext'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import { WallPage } from './WallPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function contextFor(wallEnabled: boolean): AppContextValue {
  return {
    repo: createLocalRepo('wall-test', 'UTC'),
    userId: 'wall-test',
    profile: { id: 'wall-test', displayName: 'Friend', timezone: 'UTC', xp: 0, createdAt: '', onboardedAt: '' },
    today: '2026-12-07',
    settings: { wallEnabled, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 },
    refreshProfile: async () => {},
    refreshSettings: async () => {},
    notify: () => {},
  }
}

describe('WallPage', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function render(wallEnabled: boolean) {
    await act(async () => {
      root.render(
        <AppContext.Provider value={contextFor(wallEnabled)}>
          <WallPage />
        </AppContext.Provider>,
      )
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  it('takes new notes while the wall is open', async () => {
    await render(true)
    expect(container.querySelector('#note-body')).not.toBeNull()
    expect(container.textContent).not.toContain('The wall is resting')
  })

  it('stops taking notes while the owner has paused the wall, but still shows the wall', async () => {
    await render(false)
    expect(container.querySelector('#note-body')).toBeNull()
    expect(container.textContent).toContain('The wall is resting')
    expect(container.textContent).toContain('The wall')
  })
})
