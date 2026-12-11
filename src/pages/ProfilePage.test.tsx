import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import { UserError } from '../domain/actions'
import { detectTimezone } from '../lib/time'
import { loadReminderSettings } from '../lib/reminders'
import { mountPage, type Mounted } from '../test/pageHarness'
import { ProfilePage } from './ProfilePage'

vi.mock('../lib/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/time')>()),
  detectTimezone: vi.fn(() => 'UTC'),
}))

const GENERIC = 'Something went wrong. Please try again.'

describe('ProfilePage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.clear()
    vi.mocked(detectTimezone).mockReturnValue('UTC')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function newRepo() {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    return createLocalRepo('page-test', 'UTC')
  }

  /** A repo that behaves like the real one, except for the methods you replace. */
  function failing(base: Mounted['repo'], methods: Partial<Record<keyof Mounted['repo'], unknown>>) {
    return Object.assign(Object.create(base) as Mounted['repo'], methods)
  }

  describe('progress and badges', () => {
    it('shows the level, the XP and the progress toward the next level', async () => {
      const repo = newRepo()
      await repo.addXp(120)
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      expect(page.text()).toMatch(/Level \d+ · 120 XP \(next level at \d+\)/)
      const bar = page.get('[role="progressbar"]')
      expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    })

    it('marks every badge as locked until it is earned, then shows it as earned', async () => {
      const repo = newRepo()
      page = await mountPage(<ProfilePage />, { repo, fresh: false })
      expect(page.text().match(/\(locked\)/g)).toHaveLength(11)
      page.unmount()

      await repo.awardBadge('first_step')
      page = await mountPage(<ProfilePage />, { repo, fresh: false })
      expect(page.text().match(/\(locked\)/g)).toHaveLength(10)
      expect(page.text()).toContain('First Step')
      expect(page.text()).not.toContain('First Step (locked)')
    })

    it('tells the person when their badges could not be loaded', async () => {
      const base = newRepo()
      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { listBadges: () => Promise.reject(new UserError('Badges are resting.')) }),
        fresh: false,
      })
      expect(page.messages).toContain('Badges are resting.')
    })
  })

  describe('display name', () => {
    it('saves the name trimmed and cut to 40 characters, then refreshes the profile', async () => {
      page = await mountPage(<ProfilePage />)
      const input = page.get<HTMLInputElement>('#display-name')
      await page.type(input, `   ${'a'.repeat(50)}   `)
      await page.submit(input.form!)

      expect((await page.repo.getProfile()).displayName).toBe('a'.repeat(40))
      expect(page.messages).toEqual(['Name updated.'])
      expect(page.refreshes.profile).toBe(1)
    })

    it('does nothing when the name is blank', async () => {
      page = await mountPage(<ProfilePage />)
      const before = (await page.repo.getProfile()).displayName
      const input = page.get<HTMLInputElement>('#display-name')
      await page.type(input, '    ')
      await page.submit(input.form!)

      expect((await page.repo.getProfile()).displayName).toBe(before)
      expect(page.messages).toEqual([])
      expect(page.refreshes.profile).toBe(0)
    })

    it('shows a safe message when saving fails, and does not claim success', async () => {
      const base = newRepo()
      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { updateProfile: () => Promise.reject(new Error('database exploded')) }),
        fresh: false,
      })
      const input = page.get<HTMLInputElement>('#display-name')
      await page.type(input, 'New name')
      await page.submit(input.form!)

      expect(page.messages).toEqual([GENERIC])
      expect(page.refreshes.profile).toBe(0)
    })

    it('passes on a message written for people, such as a name that is not allowed', async () => {
      const base = newRepo()
      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { updateProfile: () => Promise.reject(new UserError('Please pick another name.')) }),
        fresh: false,
      })
      const input = page.get<HTMLInputElement>('#display-name')
      await page.type(input, 'Nope')
      await page.submit(input.form!)
      expect(page.messages).toEqual(['Please pick another name.'])
    })
  })

  describe('timezone', () => {
    it('offers no button while the profile already matches the device', async () => {
      page = await mountPage(<ProfilePage />)
      expect(page.hasButton('Use device timezone')).toBe(false)
    })

    it('offers the device timezone when it differs, and saves it on tap', async () => {
      vi.mocked(detectTimezone).mockReturnValue('Asia/Kolkata')
      page = await mountPage(<ProfilePage />)

      await page.click(page.button('Use device timezone (Asia/Kolkata)'))

      expect((await page.repo.getProfile()).timezone).toBe('Asia/Kolkata')
      expect(page.messages).toEqual(['Timezone set to Asia/Kolkata.'])
      expect(page.refreshes.profile).toBe(1)
      // Now it matches, so the button goes away.
      expect(page.hasButton('Use device timezone')).toBe(false)
    })

    it('shows a safe message when the timezone cannot be saved', async () => {
      vi.mocked(detectTimezone).mockReturnValue('Asia/Kolkata')
      const base = newRepo()
      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { updateProfile: () => Promise.reject(new Error('offline')) }),
        fresh: false,
      })
      await page.click(page.button('Use device timezone'))
      expect(page.messages).toEqual([GENERIC])
    })
  })

  describe('daily reminder', () => {
    function stubNotification(permission: NotificationPermission, requested: NotificationPermission = 'granted') {
      const requestPermission = vi.fn(async () => requested)
      vi.stubGlobal('Notification', { permission, requestPermission })
      return requestPermission
    }

    it('says so when this browser has no notifications', async () => {
      vi.stubGlobal('Notification', undefined)
      page = await mountPage(<ProfilePage />)
      expect(page.text()).toContain('Notification permission: not supported in this browser.')
    })

    it('asks for permission the first time it is switched on, and remembers the choice', async () => {
      const requestPermission = stubNotification('default', 'granted')
      page = await mountPage(<ProfilePage />)
      const box = page.get<HTMLInputElement>('input[type="checkbox"]')

      await page.click(box)

      expect(requestPermission).toHaveBeenCalledTimes(1)
      expect(page.text()).toContain('Notification permission: granted.')
      expect(loadReminderSettings().enabled).toBe(true)
      expect(page.messages).toEqual(['Daily reminder on. Keep this tab open to receive it.'])
    })

    it('does not ask again when permission was already decided, and switches off cleanly', async () => {
      const requestPermission = stubNotification('denied')
      page = await mountPage(<ProfilePage />)
      const box = page.get<HTMLInputElement>('input[type="checkbox"]')

      await page.click(box)
      expect(requestPermission).not.toHaveBeenCalled()
      expect(page.text()).toContain('Notification permission: denied.')
      expect(loadReminderSettings().enabled).toBe(true)

      await page.click(box)
      expect(loadReminderSettings().enabled).toBe(false)
      expect(page.messages.at(-1)).toBe('Daily reminder off.')
    })

    it('keeps the chosen time, and lets today fire again after a change', async () => {
      stubNotification('granted')
      localStorage.setItem('motivate-me:reminder', JSON.stringify({ enabled: true, time: '09:00', lastFiredDay: '2026-12-07' }))
      page = await mountPage(<ProfilePage />, { fresh: false })

      expect(page.get<HTMLInputElement>('#reminder-time').value).toBe('09:00')
      await page.type(page.get('#reminder-time'), '07:30')

      expect(page.get<HTMLInputElement>('#reminder-time').value).toBe('07:30')
      const saved = loadReminderSettings()
      expect(saved).toMatchObject({ enabled: true, time: '07:30' })
      expect(saved.lastFiredDay).toBeUndefined()
    })
  })

  describe('deleting the account', () => {
    it('does nothing unless the person confirms', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      const signOut = vi.fn(async () => {})
      page = await mountPage(<ProfilePage />, { auth: { mode: 'supabase', signOut } })
      const deleteAccount = vi.spyOn(page.repo, 'deleteAccount')

      await page.click(page.button('Delete my account and data'))

      expect(confirm).toHaveBeenCalledWith('Delete your account and all of your data? This cannot be undone.')
      expect(deleteAccount).not.toHaveBeenCalled()
      expect(signOut).not.toHaveBeenCalled()
    })

    it('deletes the data, then signs out, when a signed-in person confirms', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      const order: string[] = []
      const signOut = vi.fn(async () => {
        order.push('signOut')
      })
      page = await mountPage(<ProfilePage />, { auth: { mode: 'supabase', signOut } })
      vi.spyOn(page.repo, 'deleteAccount').mockImplementation(async () => {
        order.push('deleteAccount')
      })

      await page.click(page.button('Delete my account and data'))

      expect(order).toEqual(['deleteAccount', 'signOut'])
    })

    it('reloads the page instead of signing out in local mode', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      const reload = vi.fn()
      vi.stubGlobal('location', { ...window.location, reload })
      const signOut = vi.fn(async () => {})
      page = await mountPage(<ProfilePage />, { auth: { mode: 'local', signOut } })
      const deleteAccount = vi.spyOn(page.repo, 'deleteAccount')

      await page.click(page.button('Delete my account and data'))

      expect(deleteAccount).toHaveBeenCalledTimes(1)
      expect(reload).toHaveBeenCalledTimes(1)
      expect(signOut).not.toHaveBeenCalled()
    })

    it('stays signed in and says what went wrong when deleting fails', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      const signOut = vi.fn(async () => {})
      const base = newRepo()
      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { deleteAccount: () => Promise.reject(new Error('server said no')) }),
        auth: { mode: 'supabase', signOut },
        fresh: false,
      })

      await page.click(page.button('Delete my account and data'))

      expect(signOut).not.toHaveBeenCalled()
      expect(page.messages).toEqual([GENERIC])
    })
  })

  describe('boost themes', () => {
    const themeButtons = (view: Mounted) =>
      [...view.container.querySelectorAll<HTMLButtonElement>('ul[aria-label="Boost themes"] button')]
    const themeButton = (view: Mounted, name: string) => {
      const found = themeButtons(view).find((b) => b.textContent === name)
      if (!found) throw new Error(`No theme ${name}`)
      return found
    }

    it('offers each tag of the boost library once, none picked at first', async () => {
      const repo = newRepo()
      const boosts = await repo.listBoosts()
      const tags = [...new Set(boosts.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b))
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      expect(themeButtons(page).map((b) => b.textContent)).toEqual(tags)
      expect(themeButtons(page).every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true)
      expect(page.text()).toContain('Pick up to 3 themes')
      expect(page.text()).toContain('Your boost for today can change')
    })

    it('saves a picked theme, marks it as pressed, and says today\'s boost may change', async () => {
      const repo = newRepo()
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      await page.click(themeButton(page, 'focus'))

      expect((await repo.getProfile()).boostThemes).toEqual(['focus'])
      expect(themeButton(page, 'focus').getAttribute('aria-pressed')).toBe('true')
      expect(page.messages).toEqual(['Boost themes saved. Today\'s boost may change.'])
    })

    it('unpicks a theme, and says so when none are left', async () => {
      const repo = newRepo()
      await repo.updateProfile({ boostThemes: ['focus'] })
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      await page.click(themeButton(page, 'focus'))

      expect((await repo.getProfile()).boostThemes).toEqual([])
      expect(themeButton(page, 'focus').getAttribute('aria-pressed')).toBe('false')
      expect(page.messages).toEqual(['Boost themes cleared.'])
    })

    it('stops at three: the others cannot be picked until one is unpicked', async () => {
      const repo = newRepo()
      await repo.updateProfile({ boostThemes: ['focus', 'habits', 'growth'] })
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      const pressed = themeButtons(page).filter((b) => b.getAttribute('aria-pressed') === 'true')
      const others = themeButtons(page).filter((b) => b.getAttribute('aria-pressed') === 'false')
      expect(pressed.map((b) => b.disabled)).toEqual([false, false, false])
      expect(others.length).toBeGreaterThan(0)
      expect(others.every((b) => b.disabled)).toBe(true)

      await page.click(themeButton(page, 'growth'))
      expect(themeButtons(page).some((b) => b.disabled)).toBe(false)
    })

    it('says something went wrong when the themes cannot be saved', async () => {
      const base = newRepo()
      const repo = failing(base, { updateProfile: () => Promise.reject(new Error('offline')) })
      page = await mountPage(<ProfilePage />, { repo, fresh: false })

      await page.click(themeButton(page, 'focus'))

      expect(page.messages).toEqual([GENERIC])
      expect(themeButton(page, 'focus').getAttribute('aria-pressed')).toBe('false')
    })

    it('hides the section when the library has no tags, and says something when it cannot load', async () => {
      const base = newRepo()
      page = await mountPage(<ProfilePage />, { repo: failing(base, { listBoosts: async () => [] }), fresh: false })
      expect(page.query('ul[aria-label="Boost themes"]')).toBeNull()
      expect(page.text()).not.toContain('Boost themes')
      page.unmount()

      page = await mountPage(<ProfilePage />, {
        repo: failing(base, { listBoosts: () => Promise.reject(new Error('offline')) }),
        fresh: false,
      })
      expect(page.messages).toEqual([GENERIC])
    })
  })

  describe('accountability buddy', () => {
    it('explains that pairing needs sign-in in local mode', async () => {
      page = await mountPage(<ProfilePage />, { auth: { mode: 'local' } })
      expect(page.text()).toContain('Accountability buddy')
      expect(page.text()).toContain('Sign in to pair with an accountability buddy.')
    })

    it('lets a signed-in person create an invite code, pair with a friend, and unpair', async () => {
      const base = newRepo()
      let currentBuddy: Awaited<ReturnType<typeof base.getMyBuddy>> = null
      const repo = failing(base, {
        getMyBuddy: async () => currentBuddy,
        createBuddyInvite: async () => ({ code: 'ABCD1234', expiresAt: '2026-12-11T00:00:00Z' }),
        acceptBuddyInvite: async () => {
          currentBuddy = {
            buddyName: 'Sam',
            doneToday: true,
            activeDaysLast7: 4,
            cheeredByMeToday: false,
            cheeredMeToday: false,
            pairedAt: '2026-12-09T00:00:00Z',
          }
        },
        unpairBuddy: async () => {
          currentBuddy = null
        },
      })

      page = await mountPage(<ProfilePage />, { repo, fresh: false, auth: { mode: 'supabase' } })
      await page.click(page.button('Create invite code'))
      expect(page.text()).toContain('ABCD1234')
      expect(page.messages.at(-1)).toContain('Invite code ready')

      await page.type(page.get('#buddy-code'), 'WXYZ5678')
      await page.submit(page.get('#buddy-code').closest('form')!)
      expect(page.text()).toContain('Paired with Sam')
      expect(page.text()).toContain('Finished a step today')
      expect(page.messages.at(-1)).toBe('Paired with your accountability buddy. You earned Better Together!')
      expect((await base.listBadges()).map((b) => b.key)).toContain('better_together')

      await page.click(page.button('Unpair buddy'))
      await page.click(page.button('Yes, unpair'))
      expect(page.text()).not.toContain('Paired with Sam')
      expect(page.messages.at(-1)).toBe('Accountability buddy unpaired.')
    })

    it('shows errors when buddy actions fail', async () => {
      const base = newRepo()
      const repo = failing(base, {
        getMyBuddy: () => Promise.reject(new Error('offline')),
        createBuddyInvite: () => Promise.reject(new Error('offline')),
        acceptBuddyInvite: () => Promise.reject(new Error('offline')),
      })
      page = await mountPage(<ProfilePage />, { repo, fresh: false, auth: { mode: 'supabase' } })
      await page.click(page.button('Create invite code'))
      expect(page.messages.at(-1)).toBe(GENERIC)

      await page.type(page.get('#buddy-code'), 'BADCODE1')
      await page.submit(page.get('#buddy-code').closest('form')!)
      expect(page.messages.at(-1)).toBe(GENERIC)
    })
  })

  describe('signing out', () => {
    it('shows a Sign out button only for signed-in accounts, and uses it', async () => {
      const signOut = vi.fn(async () => {})
      page = await mountPage(<ProfilePage />, { auth: { mode: 'supabase', signOut } })
      await page.click(page.button('Sign out'))
      expect(signOut).toHaveBeenCalledTimes(1)
    })

    it('has no Sign out button in local mode', async () => {
      page = await mountPage(<ProfilePage />, { auth: { mode: 'local' } })
      expect(page.hasButton('Sign out')).toBe(false)
    })

    it('links to the privacy notice', async () => {
      page = await mountPage(<ProfilePage />)
      expect(page.get<HTMLAnchorElement>('a[href="/privacy"]').textContent).toBe('privacy notice')
    })
  })
})
