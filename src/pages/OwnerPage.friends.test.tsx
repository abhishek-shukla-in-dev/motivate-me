import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { FriendActivity } from '../data/types'
import { mountPage, type Mounted } from '../test/pageHarness'
import { OwnerPage } from './OwnerPage'

const TODAY = '2026-12-09'

const friend = (displayName: string, lastActiveDay: string | null, xp = 10): FriendActivity => ({
  displayName,
  lastActiveDay,
  stepsLast7: 3,
  daysActiveLast7: 2,
  xp,
})

describe('OwnerPage friends list', () => {
  let page: Mounted | undefined

  beforeEach(() => localStorage.removeItem(LOCAL_STORAGE_KEY))
  afterEach(() => {
    page?.unmount()
    page = undefined
  })

  async function open(friends: FriendActivity[], owner = true) {
    const repo: Repo = {
      ...createLocalRepo('owner-friends', 'UTC'),
      isOwner: async () => owner,
      listFriendsActivity: async () => friends,
    }
    page = await mountPage(<OwnerPage />, { repo, fresh: false, today: TODAY })
    return page
  }

  it('says when each friend was last active, in plain words', async () => {
    const view = await open([
      friend('Asha', TODAY, 1),
      friend('Ben', '2026-12-08', 2),
      friend('Chen', '2026-12-04', 3),
      friend('Dee', null, 4),
    ])

    const text = view.text()
    expect(text).toContain('AshaLast active today · 3 steps · 2 of 7 days · 1 XP')
    expect(text).toContain('BenLast active yesterday')
    expect(text).toContain('ChenLast active 5 days ago')
    expect(text).toContain('DeeLast active never finished a step')
  })

  it('treats a day in the future as today rather than showing a negative number', async () => {
    const view = await open([friend('Eve', '2026-12-12')])
    expect(view.text()).toContain('EveLast active today')
  })

  it('says so when nobody else has joined', async () => {
    const view = await open([])
    expect(view.text()).toContain('No other accounts yet.')
  })

  it('shows nothing of the admin pages to anyone who is not the owner', async () => {
    const view = await open([friend('Asha', TODAY)], false)
    expect(view.text()).toContain('This page is only for the admin.')
    expect(view.text()).not.toContain('Asha')
    expect(view.text()).not.toContain('Switches and AI')
  })
})
