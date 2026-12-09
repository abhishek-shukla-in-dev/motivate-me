import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../../data/localRepo'
import type {
  AccountSummary,
  AiUsage,
  OwnerAction,
  OwnerAnnouncement,
  OwnerApi,
  OwnerBoost,
  OwnerChallenge,
  OwnerContent,
} from '../../data/owner'
import type { Repo } from '../../data/repo'
import type { AppSettings } from '../../data/types'
import { UserError } from '../../domain/actions'
import { mountPage, type Mounted } from '../../test/pageHarness'
import { AccountsSection } from './AccountsSection'
import { ActionsSection } from './ActionsSection'
import { AnnouncementsSection } from './AnnouncementsSection'
import { ContentSection } from './ContentSection'
import { InsightsSection } from './InsightsSection'
import { runOwnerAction } from './runOwnerAction'
import { SettingsSection } from './SettingsSection'

const GENERIC = 'Something went wrong. Please try again.'

type Fake = { [K in keyof OwnerApi]: ReturnType<typeof vi.fn> & OwnerApi[K] }

/** An owner API where every call works and returns something plain, ready to be overridden. */
function fakeOwner(overrides: Partial<OwnerApi> = {}): Fake {
  const api = {
    listRecentActions: vi.fn(async () => [] as OwnerAction[]),
    listAnnouncements: vi.fn(async () => [] as OwnerAnnouncement[]),
    createAnnouncement: vi.fn(async () => {}),
    endAnnouncement: vi.fn(async () => {}),
    setFeedbackStatus: vi.fn(async () => {}),
    listContent: vi.fn(async (): Promise<OwnerContent> => ({ boosts: [], challenges: [] })),
    saveBoost: vi.fn(async () => {}),
    setBoostActive: vi.fn(async () => {}),
    saveChallenge: vi.fn(async () => {}),
    setChallengeActive: vi.fn(async () => {}),
    listReportedNotes: vi.fn(async () => []),
    setNoteStatus: vi.fn(async () => {}),
    deleteNote: vi.fn(async () => {}),
    setSetting: vi.fn(async () => {}),
    aiUsage: vi.fn(
      async (): Promise<AiUsage> => ({
        requestsLastDay: 12,
        inputTokens: 3400,
        outputTokens: 560,
        estimatedUsd: 0.0123,
        globalDailyLimit: 200,
      }),
    ),
    getInsights: vi.fn(async () => ({
      weeklyActive: [],
      challenges: [],
      wallLast30d: { notesPosted: 0, reactions: { heart: 0, strong: 0, thanks: 0 } },
      aiLast30d: [],
    })),
    listAccounts: vi.fn(async () => [] as AccountSummary[]),
    renameAccount: vi.fn(async () => {}),
    blockAccount: vi.fn(async () => 0),
    unblockAccount: vi.fn(async () => {}),
    deleteAccount: vi.fn(async () => {}),
    exportAccount: vi.fn(async () => ({ steps: [] })),
    ...overrides,
  }
  return api as unknown as Fake
}

const asha: AccountSummary = {
  id: 'aaaaaaaa-1111',
  name: 'Asha',
  joinedAt: '2026-11-01T10:00:00Z',
  lastSignInAt: '2026-12-06T10:00:00Z',
  isBlocked: false,
  isOwnerAccount: false,
  stepsLast7: 4,
  xp: 120,
}

const boost: OwnerBoost = { id: 'start-small', text: 'Start small.', author: 'Motivate Me', tags: ['calm', 'start'], active: true }
const challenge: OwnerChallenge = {
  id: 'seven-days',
  title: 'Seven days',
  description: 'Show up for a week.',
  durationDays: 7,
  xpReward: 100,
  active: true,
}

describe('runOwnerAction', () => {
  it('says the given success message, reloads and resolves true when the action works', async () => {
    const notify = vi.fn()
    const reload = vi.fn()
    expect(await runOwnerAction(async () => {}, { success: 'Done.', notify, reload })).toBe(true)
    expect(notify).toHaveBeenCalledExactlyOnceWith('Done.')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('prefers the message the action returns', async () => {
    const notify = vi.fn()
    await runOwnerAction(async () => 'Blocked. 2 wall notes were hidden.', { success: 'Done.', notify, reload: vi.fn() })
    expect(notify).toHaveBeenCalledExactlyOnceWith('Blocked. 2 wall notes were hidden.')
  })

  it('shows the database’s plain message when it refused on purpose, still reloads, and resolves false', async () => {
    const notify = vi.fn()
    const reload = vi.fn()
    const ok = await runOwnerAction(() => Promise.reject(new UserError('That id is taken.')), {
      success: 'Done.',
      notify,
      reload,
    })
    expect(ok).toBe(false)
    expect(notify).toHaveBeenCalledExactlyOnceWith('That id is taken.')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('keeps technical errors out of sight', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const notify = vi.fn()
    const reload = vi.fn()
    const ok = await runOwnerAction(() => Promise.reject(new Error('relation "x" does not exist')), {
      success: 'Done.',
      notify,
      reload,
    })
    expect(ok).toBe(false)
    expect(notify).toHaveBeenCalledExactlyOnceWith(GENERIC)
    expect(reload).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })
})

describe('admin sections', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function open(section: ReactElement, owner: Fake, extra: Partial<Repo> = {}) {
    const base = createLocalRepo('owner-test', 'UTC')
    const repo: Repo = { ...base, ...extra, owner }
    page = await mountPage(section, { repo, fresh: false })
    return page
  }

  /** The input or text area inside the label that contains this text. */
  function field(view: Mounted, label: string): HTMLInputElement | HTMLTextAreaElement {
    const found = [...view.container.querySelectorAll('label')].find((l) => l.textContent?.includes(label))
    const control = found?.querySelector('input, textarea')
    if (!control) throw new Error(`No field "${label}"`)
    return control as HTMLInputElement | HTMLTextAreaElement
  }

  describe('Accounts', () => {
    it('says so when there are no accounts', async () => {
      const view = await open(<AccountsSection />, fakeOwner())
      expect(view.text()).toContain('No accounts yet.')
    })

    it('shows counts, "never" for a missing sign-in, and the Admin and Blocked labels', async () => {
      const owner = fakeOwner({
        listAccounts: async () => [
          { ...asha, lastSignInAt: null },
          { ...asha, id: 'b', name: 'Boss', isOwnerAccount: true },
          { ...asha, id: 'c', name: 'Cal', isBlocked: true },
        ],
      })
      const view = await open(<AccountsSection />, owner)
      expect(view.text()).toContain('last sign-in never')
      expect(view.text()).toContain('4 steps in 7 days · 120 XP')
      expect(view.text()).toContain('Admin')
      expect(view.text()).toContain('Blocked')
      expect(view.text()).toContain('Admin accounts can only be changed in the database.')
      // Four actions each for the two ordinary accounts; the admin account has none.
      expect(view.container.querySelectorAll('button').length).toBe(8)
    })

    it('renames an account and closes the editor', async () => {
      const owner = fakeOwner({ listAccounts: vi.fn(async () => [asha]) })
      const view = await open(<AccountsSection />, owner)

      await view.click(view.button('Rename'))
      const input = view.get<HTMLInputElement>('input[aria-label="Rename Asha"]')
      expect(input.value).toBe('Asha')
      await view.type(input, 'Ash')
      await view.submit(view.get('form[aria-label="Rename Asha"]'))

      expect(owner.renameAccount).toHaveBeenCalledExactlyOnceWith('aaaaaaaa-1111', 'Ash')
      expect(view.messages).toEqual(['Name updated.'])
      expect(view.query('input[aria-label="Rename Asha"]')).toBeNull()
      expect(owner.listAccounts).toHaveBeenCalledTimes(2)
    })

    it('keeps the editor open when the rename is refused', async () => {
      const owner = fakeOwner({
        listAccounts: async () => [asha],
        renameAccount: vi.fn(() => Promise.reject(new UserError('Names can be up to 40 characters.'))),
      })
      const view = await open(<AccountsSection />, owner)

      await view.click(view.button('Rename'))
      await view.submit(view.get('form[aria-label="Rename Asha"]'))

      expect(view.messages).toEqual(['Names can be up to 40 characters.'])
      expect(view.query('input[aria-label="Rename Asha"]')).not.toBeNull()
    })

    it('closes the rename editor on Cancel without saving', async () => {
      const owner = fakeOwner({ listAccounts: async () => [asha] })
      const view = await open(<AccountsSection />, owner)

      await view.click(view.button('Rename'))
      await view.click(view.get('form[aria-label="Rename Asha"] button[type="button"]'))

      expect(owner.renameAccount).not.toHaveBeenCalled()
      expect(view.query('form[aria-label="Rename Asha"]')).toBeNull()
      expect(view.hasButton('Rename')).toBe(true)
    })

    describe('exporting', () => {
      function stubDownload() {
        const created: Blob[] = []
        const revoked: string[] = []
        const names: string[] = []
        vi.stubGlobal(
          'URL',
          Object.assign(function URLStub() {}, {
            createObjectURL: (blob: Blob) => {
              created.push(blob)
              return 'blob:export'
            },
            revokeObjectURL: (url: string) => revoked.push(url),
          }),
        )
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
          names.push(this.download)
        })
        return { created, revoked, names }
      }

      it('downloads the account’s data as a named JSON file', async () => {
        const download = stubDownload()
        const owner = fakeOwner({
          listAccounts: async () => [asha],
          exportAccount: vi.fn(async () => ({ steps: ['a'] })),
        })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Export data'))

        expect(owner.exportAccount).toHaveBeenCalledExactlyOnceWith('aaaaaaaa-1111')
        expect(download.names).toEqual(['motivate-me-account-aaaaaaaa.json'])
        expect(download.created).toHaveLength(1)
        expect(download.created[0].type).toBe('application/json')
        expect(JSON.parse(await download.created[0].text())).toEqual({ steps: ['a'] })
        expect(download.revoked).toEqual(['blob:export'])
        expect(view.messages).toEqual(['Export downloaded.'])
        expect(view.container.querySelector('a')).toBeNull()
      })

      it('says something went wrong and downloads nothing when the export fails', async () => {
        const download = stubDownload()
        const owner = fakeOwner({
          listAccounts: async () => [asha],
          exportAccount: vi.fn(() => Promise.reject(new Error('timeout'))),
        })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Export data'))

        expect(view.messages).toEqual([GENERIC])
        expect(download.created).toHaveLength(0)
      })
    })

    describe('blocking and unblocking', () => {
      it('needs a second press, then says how many notes were hidden (one note, singular)', async () => {
        const owner = fakeOwner({ listAccounts: async () => [asha], blockAccount: vi.fn(async () => 1) })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Block'))
        expect(owner.blockAccount).not.toHaveBeenCalled()
        await view.click(view.button('Yes, block'))

        expect(owner.blockAccount).toHaveBeenCalledExactlyOnceWith('aaaaaaaa-1111')
        expect(view.messages).toEqual(['Blocked. 1 wall note was hidden.'])
      })

      it('uses the plural for none or several', async () => {
        const blockAccount = vi.fn(async () => 0)
        const owner = fakeOwner({ listAccounts: async () => [asha], blockAccount })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Block'))
        await view.click(view.button('Yes, block'))
        blockAccount.mockResolvedValueOnce(3)
        await view.click(view.button('Block'))
        await view.click(view.button('Yes, block'))

        expect(view.messages).toEqual(['Blocked. 0 wall notes were hidden.', 'Blocked. 3 wall notes were hidden.'])
      })

      it('backs out on Cancel', async () => {
        const owner = fakeOwner({ listAccounts: async () => [asha] })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Block'))
        await view.click(view.button('Cancel'))

        expect(owner.blockAccount).not.toHaveBeenCalled()
        expect(view.hasButton('Block')).toBe(true)
      })

      it('unblocks a blocked account after a second press', async () => {
        const owner = fakeOwner({ listAccounts: async () => [{ ...asha, isBlocked: true }] })
        const view = await open(<AccountsSection />, owner)

        expect(view.hasButton(/^Block$/)).toBe(false)
        await view.click(view.button('Unblock'))
        await view.click(view.button('Yes, unblock'))

        expect(owner.unblockAccount).toHaveBeenCalledExactlyOnceWith('aaaaaaaa-1111')
        expect(view.messages).toEqual(['Account unblocked.'])
      })

      it('shows the reason when blocking is refused', async () => {
        const owner = fakeOwner({
          listAccounts: async () => [asha],
          blockAccount: vi.fn(() => Promise.reject(new UserError('Admin accounts cannot be blocked.'))),
        })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Block'))
        await view.click(view.button('Yes, block'))

        expect(view.messages).toEqual(['Admin accounts cannot be blocked.'])
      })
    })

    describe('deleting', () => {
      it('deletes only after a second press, then reloads the list', async () => {
        const owner = fakeOwner({ listAccounts: vi.fn(async () => [asha]) })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Delete account'))
        expect(owner.deleteAccount).not.toHaveBeenCalled()
        await view.click(view.button('Yes, delete everything'))

        expect(owner.deleteAccount).toHaveBeenCalledExactlyOnceWith('aaaaaaaa-1111')
        expect(view.messages).toEqual(['Account deleted.'])
        expect(owner.listAccounts).toHaveBeenCalledTimes(2)
      })

      it('shows why a delete was refused, and reloads anyway', async () => {
        const owner = fakeOwner({
          listAccounts: vi.fn(async () => [asha]),
          deleteAccount: vi.fn(() => Promise.reject(new UserError('Account not found.'))),
        })
        const view = await open(<AccountsSection />, owner)

        await view.click(view.button('Delete account'))
        await view.click(view.button('Yes, delete everything'))

        expect(view.messages).toEqual(['Account not found.'])
        expect(owner.listAccounts).toHaveBeenCalledTimes(2)
      })
    })

    it('says something went wrong when accounts cannot be loaded', async () => {
      const owner = fakeOwner({ listAccounts: vi.fn(() => Promise.reject(new Error('offline'))) })
      const view = await open(<AccountsSection />, owner)
      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Loading...')
    })
  })

  describe('Boosts and challenges', () => {
    const content = (overrides: Partial<OwnerContent> = {}) =>
      vi.fn(async (): Promise<OwnerContent> => ({ boosts: [boost], challenges: [challenge], ...overrides }))

    it('lists boosts with author and tags, and challenges with length and reward', async () => {
      const retired = { ...boost, id: 'old', text: 'Old one', tags: [], active: false }
      const owner = fakeOwner({ listContent: content({ boosts: [boost, retired] }) })
      const view = await open(<ContentSection />, owner)

      expect(view.text()).toContain('Start small.')
      expect(view.text()).toContain('Motivate Me · calm, start · Active')
      expect(view.text()).toContain('Motivate Me · Retired')
      expect(view.text()).toContain('7 days · 100 XP · Active')
    })

    describe('boosts', () => {
      it('adds a new boost with the id lowercased and the tags cleaned up', async () => {
        const owner = fakeOwner({ listContent: content() })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Add a boost'))
        expect(view.query('form[aria-label="New boost"]')).not.toBeNull()
        await view.type(field(view, 'Id'), 'Take-A-Breath')
        await view.type(field(view, 'Author'), 'Mia')
        await view.type(field(view, 'Text'), 'Breathe in.')
        await view.type(field(view, 'Tags'), ' Calm, , FOCUS ,')
        await view.submit(view.get('form[aria-label="New boost"]'))

        expect(owner.saveBoost).toHaveBeenCalledExactlyOnceWith({
          id: 'take-a-breath',
          text: 'Breathe in.',
          author: 'Mia',
          tags: ['calm', 'focus'],
          active: true,
        })
        expect(view.messages).toEqual(['Boost saved.'])
        expect(view.query('form[aria-label="New boost"]')).toBeNull()
      })

      it('keeps the form open and shows the database’s reason when a boost is refused', async () => {
        const owner = fakeOwner({
          listContent: content(),
          saveBoost: vi.fn(() => Promise.reject(new UserError('Boost text is required.'))),
        })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Add a boost'))
        await view.submit(view.get('form[aria-label="New boost"]'))

        expect(view.messages).toEqual(['Boost text is required.'])
        expect(view.query('form[aria-label="New boost"]')).not.toBeNull()
        expect((view.button('Save boost') as HTMLButtonElement).disabled).toBe(false)
      })

      it('edits an existing boost: the id is fixed and the active state is kept', async () => {
        const owner = fakeOwner({ listContent: content({ boosts: [{ ...boost, active: false }] }) })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Edit'))
        const id = field(view, 'Id') as HTMLInputElement
        expect(id.value).toBe('start-small')
        expect(id.disabled).toBe(true)
        expect(field(view, 'Tags').value).toBe('calm, start')
        await view.type(field(view, 'Text'), 'Start tiny.')
        await view.submit(view.get('form[aria-label="Edit boost"]'))

        expect(owner.saveBoost).toHaveBeenCalledExactlyOnceWith({
          id: 'start-small',
          text: 'Start tiny.',
          author: 'Motivate Me',
          tags: ['calm', 'start'],
          active: false,
        })
      })

      it('closes the editor on Cancel without saving', async () => {
        const owner = fakeOwner({ listContent: content() })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Add a boost'))
        await view.click(view.get('form[aria-label="New boost"] button[type="button"]'))

        expect(owner.saveBoost).not.toHaveBeenCalled()
        expect(view.query('form[aria-label="New boost"]')).toBeNull()
      })

      it('retires an active boost and restores a retired one', async () => {
        const owner = fakeOwner({
          listContent: content({ boosts: [boost, { ...boost, id: 'old', text: 'Old one', active: false }] }),
        })
        const view = await open(<ContentSection />, owner)

        const retire = [...view.container.querySelectorAll('button')].filter((b) => b.textContent === 'Retire')
        const restore = [...view.container.querySelectorAll('button')].filter((b) => b.textContent === 'Restore')
        await view.click(retire[0])
        await view.click(restore[0])

        expect(owner.setBoostActive.mock.calls).toEqual([
          ['start-small', false],
          ['old', true],
        ])
        expect(view.messages).toEqual(['Boost retired.', 'Boost is active again.'])
      })

      it('shows why a retire was refused', async () => {
        const owner = fakeOwner({
          listContent: content(),
          setBoostActive: vi.fn(() => Promise.reject(new UserError('Boost not found.'))),
        })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Retire'))

        expect(view.messages).toEqual(['Boost not found.'])
      })
    })

    describe('challenges', () => {
      it('adds a challenge with the numbers read as numbers', async () => {
        const owner = fakeOwner({ listContent: content() })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Add a challenge'))
        await view.type(field(view, 'Id'), 'Thirty-Days')
        await view.type(field(view, 'Title'), 'Thirty days')
        await view.type(field(view, 'Description'), 'A month of steps.')
        await view.type(field(view, 'Length in days'), '30')
        await view.type(field(view, 'XP reward'), '250')
        await view.submit(view.get('form[aria-label="New challenge"]'))

        expect(owner.saveChallenge).toHaveBeenCalledExactlyOnceWith({
          id: 'thirty-days',
          title: 'Thirty days',
          description: 'A month of steps.',
          durationDays: 30,
          xpReward: 250,
          active: true,
        })
        expect(view.messages).toEqual(['Challenge saved.'])
        expect(view.query('form[aria-label="New challenge"]')).toBeNull()
      })

      it('starts a new challenge at 7 days and 100 XP', async () => {
        const view = await open(<ContentSection />, fakeOwner({ listContent: content() }))
        await view.click(view.button('Add a challenge'))
        expect(field(view, 'Length in days').value).toBe('7')
        expect(field(view, 'XP reward').value).toBe('100')
      })

      it('keeps the form open when a challenge is refused', async () => {
        const owner = fakeOwner({
          listContent: content(),
          saveChallenge: vi.fn(() => Promise.reject(new UserError('Length must be 1 to 60 days.'))),
        })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Add a challenge'))
        await view.submit(view.get('form[aria-label="New challenge"]'))

        expect(view.messages).toEqual(['Length must be 1 to 60 days.'])
        expect(view.query('form[aria-label="New challenge"]')).not.toBeNull()
      })

      it('edits an existing challenge with its id fixed, and cancels cleanly', async () => {
        const owner = fakeOwner({ listContent: content() })
        const view = await open(<ContentSection />, owner)

        const edit = [...view.container.querySelectorAll('button')].filter((b) => b.textContent === 'Edit')
        await view.click(edit[1])
        const id = field(view, 'Id') as HTMLInputElement
        expect(id.value).toBe('seven-days')
        expect(id.disabled).toBe(true)
        expect(field(view, 'Title').value).toBe('Seven days')

        await view.click(view.get('form[aria-label="Edit challenge"] button[type="button"]'))
        expect(view.query('form[aria-label="Edit challenge"]')).toBeNull()
        expect(owner.saveChallenge).not.toHaveBeenCalled()
      })

      it('retires an active challenge and restores a retired one', async () => {
        const owner = fakeOwner({
          listContent: content({ boosts: [], challenges: [challenge, { ...challenge, id: 'old', active: false }] }),
        })
        const view = await open(<ContentSection />, owner)

        await view.click(view.button('Retire'))
        await view.click(view.button('Restore'))

        expect(owner.setChallengeActive.mock.calls).toEqual([
          ['seven-days', false],
          ['old', true],
        ])
        expect(view.messages).toEqual(['Challenge retired.', 'Challenge is active again.'])
      })
    })

    it('says something went wrong when the content cannot be loaded', async () => {
      const owner = fakeOwner({ listContent: vi.fn(() => Promise.reject(new Error('offline'))) })
      const view = await open(<ContentSection />, owner)
      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Loading...')
    })
  })

  describe('Announcements', () => {
    const live: OwnerAnnouncement = { id: 1, body: 'We are live', startsAt: '2026-12-01T10:00:00Z', endsAt: null, live: true }
    const ended: OwnerAnnouncement = { id: 2, body: 'Old news', startsAt: '2026-11-01T10:00:00Z', endsAt: '2026-11-02T10:00:00Z', live: false }

    const publishForm = (view: Mounted) => view.get('textarea[aria-label="Announcement text"]').closest('form') as HTMLFormElement

    it('says so when there are none, and keeps Publish off until there is text', async () => {
      const view = await open(<AnnouncementsSection />, fakeOwner())
      expect(view.text()).toContain('No announcements yet.')
      expect((view.button('Publish') as HTMLButtonElement).disabled).toBe(true)
      await view.type(view.get('textarea[aria-label="Announcement text"]'), '   ')
      expect((view.button('Publish') as HTMLButtonElement).disabled).toBe(true)
    })

    it('does nothing when a blank message is submitted anyway', async () => {
      const owner = fakeOwner()
      const view = await open(<AnnouncementsSection />, owner)
      await view.submit(publishForm(view))
      expect(owner.createAnnouncement).not.toHaveBeenCalled()
      expect(view.messages).toEqual([])
    })

    it('publishes for three days by default, trimming the text and clearing the box', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00Z') })
      const owner = fakeOwner()
      const view = await open(<AnnouncementsSection />, owner)

      await view.type(view.get('textarea[aria-label="Announcement text"]'), '  Hello all  ')
      await view.submit(publishForm(view))

      expect(owner.createAnnouncement).toHaveBeenCalledExactlyOnceWith('Hello all', '2026-12-10T12:00:00.000Z')
      expect(view.messages).toEqual(['Announcement is live.'])
      expect(view.get<HTMLTextAreaElement>('textarea[aria-label="Announcement text"]').value).toBe('')
    })

    it('offers one, three and seven days, or until ended', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00Z') })
      const owner = fakeOwner()
      const view = await open(<AnnouncementsSection />, owner)
      const select = view.get<HTMLSelectElement>('select[aria-label="Show for"]')
      expect([...select.options].map((o) => o.textContent)).toEqual(['Until I end it', '1 day', '3 days', '7 days'])

      const publish = async (value: string) => {
        await view.type(select, value)
        await view.type(view.get('textarea[aria-label="Announcement text"]'), 'Hi')
        await view.submit(publishForm(view))
      }
      await publish('open')
      await publish('1')
      await publish('7')

      expect(owner.createAnnouncement.mock.calls).toEqual([
        ['Hi', null],
        ['Hi', '2026-12-08T12:00:00.000Z'],
        ['Hi', '2026-12-14T12:00:00.000Z'],
      ])
    })

    it('keeps the text when publishing is refused so it can be fixed', async () => {
      const owner = fakeOwner({
        createAnnouncement: vi.fn(() => Promise.reject(new UserError('Announcements can be up to 280 characters.'))),
      })
      const view = await open(<AnnouncementsSection />, owner)

      await view.type(view.get('textarea[aria-label="Announcement text"]'), 'Hello')
      await view.submit(publishForm(view))

      expect(view.messages).toEqual(['Announcements can be up to 280 characters.'])
      expect(view.get<HTMLTextAreaElement>('textarea[aria-label="Announcement text"]').value).toBe('Hello')
      expect((view.button('Publish') as HTMLButtonElement).disabled).toBe(false)
    })

    it('shows live and ended announcements, and only live ones can be ended', async () => {
      const owner = fakeOwner({ listAnnouncements: async () => [live, ended] })
      const view = await open(<AnnouncementsSection />, owner)

      expect(view.text()).toContain('Live until ended')
      expect(view.text()).toContain('Ended ·')
      expect(view.container.querySelectorAll('button').length).toBe(2) // Publish and one "End now"
    })

    it('says when a live announcement ends', async () => {
      const owner = fakeOwner({
        listAnnouncements: async () => [{ ...live, endsAt: '2026-12-09T10:00:00Z' }],
      })
      const view = await open(<AnnouncementsSection />, owner)
      expect(view.text()).toContain(`Live until ${new Date('2026-12-09T10:00:00Z').toLocaleString()}`)
    })

    it('ends an announcement after a second press', async () => {
      const owner = fakeOwner({ listAnnouncements: async () => [live] })
      const view = await open(<AnnouncementsSection />, owner)

      await view.click(view.button('End now'))
      expect(owner.endAnnouncement).not.toHaveBeenCalled()
      await view.click(view.button('Yes, end it'))

      expect(owner.endAnnouncement).toHaveBeenCalledExactlyOnceWith(1)
      expect(view.messages).toEqual(['Announcement ended.'])
    })

    it('shows why ending was refused', async () => {
      const owner = fakeOwner({
        listAnnouncements: async () => [live],
        endAnnouncement: vi.fn(() => Promise.reject(new UserError('Announcement not found.'))),
      })
      const view = await open(<AnnouncementsSection />, owner)

      await view.click(view.button('End now'))
      await view.click(view.button('Yes, end it'))

      expect(view.messages).toEqual(['Announcement not found.'])
    })
  })

  describe('Switches and AI', () => {
    const settings = (overrides: Partial<AppSettings> = {}) =>
      vi.fn(async (): Promise<AppSettings> => ({ wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200, ...overrides }))

    it('shows the current switches, limit and the last day of usage', async () => {
      const view = await open(<SettingsSection />, fakeOwner(), { getSettings: settings() })

      expect(view.text()).toContain('Open for new notes.')
      expect(view.text()).toContain('On. Users can ask for ideas.')
      expect(view.get<HTMLInputElement>('#global-limit').value).toBe('200')
      expect(view.text()).toContain('12 of 200 requests used')
      expect(view.text()).toContain('3,400 input and 560 output tokens')
      expect(view.text()).toContain('about $0.0123')
    })

    /** Settings that change when the owner changes them, like the real database. */
    function liveSettings() {
      const state: AppSettings = { wallEnabled: true, stepIdeasEnabled: true, aiDailyGlobalLimit: 200 }
      const owner = fakeOwner({
        setSetting: vi.fn(async (key, value) => {
          if (key === 'wall_enabled') state.wallEnabled = value as boolean
          if (key === 'step_ideas_enabled') state.stepIdeasEnabled = value as boolean
          if (key === 'ai_daily_global_limit') state.aiDailyGlobalLimit = value as number
        }),
      })
      return { owner, getSettings: async () => ({ ...state }) }
    }

    it('pauses and reopens the wall, refreshing the app each time', async () => {
      const { owner, getSettings } = liveSettings()
      const view = await open(<SettingsSection />, owner, { getSettings })

      await view.click(view.button('Pause new notes'))
      expect(view.text()).toContain('Paused. No new notes.')
      await view.click(view.button('Reopen the wall'))
      expect(view.text()).toContain('Open for new notes.')

      expect(owner.setSetting.mock.calls).toEqual([
        ['wall_enabled', false],
        ['wall_enabled', true],
      ])
      expect(view.messages).toEqual(['The wall is paused.', 'The wall is open again.'])
      expect(view.refreshes.settings).toBe(2)
    })

    it('turns step and goal ideas off and back on', async () => {
      const { owner, getSettings } = liveSettings()
      const view = await open(<SettingsSection />, owner, { getSettings })

      await view.click(view.button('Turn off'))
      expect(view.text()).toContain('Off. The button is hidden.')
      await view.click(view.button('Turn on'))
      expect(view.text()).toContain('On. Users can ask for ideas.')

      expect(owner.setSetting.mock.calls).toEqual([
        ['step_ideas_enabled', false],
        ['step_ideas_enabled', true],
      ])
      expect(view.messages).toEqual(['Step and goal ideas are off.', 'Step and goal ideas are on.'])
    })

    it('shows the database’s reason when a switch is refused, and does not refresh the app', async () => {
      const owner = fakeOwner({ setSetting: vi.fn(() => Promise.reject(new UserError('Not allowed.'))) })
      const view = await open(<SettingsSection />, owner, { getSettings: settings() })

      await view.click(view.button('Pause new notes'))

      expect(view.messages).toEqual(['Not allowed.'])
      expect(view.refreshes.settings).toBe(0)
    })

    it('keeps Save limit off until the number changes, then saves it', async () => {
      const owner = fakeOwner()
      const view = await open(<SettingsSection />, owner, { getSettings: settings() })
      const save = () => view.button('Save limit') as HTMLButtonElement

      expect(save().disabled).toBe(true)
      await view.type(view.get('#global-limit'), '200')
      expect(save().disabled).toBe(true)
      await view.type(view.get('#global-limit'), '350')
      expect(save().disabled).toBe(false)
      await view.click(save())

      expect(owner.setSetting).toHaveBeenCalledExactlyOnceWith('ai_daily_global_limit', 350)
      expect(view.messages).toEqual(['Daily limit saved.'])
    })

    it.each([['-1'], ['1.5'], ['10001'], ['abc'], ['']])('refuses the limit "%s" (a cleared box counts) without calling the database', async (text) => {
      const owner = fakeOwner()
      const view = await open(<SettingsSection />, owner, { getSettings: settings() })

      await view.type(view.get('#global-limit'), text)
      await view.click(view.button('Save limit'))

      expect(owner.setSetting).not.toHaveBeenCalled()
      expect(view.messages).toEqual(['Enter a whole number from 0 to 10000.'])
    })

    it('accepts the edges, 0 and 10000', async () => {
      const owner = fakeOwner()
      const view = await open(<SettingsSection />, owner, { getSettings: settings() })

      await view.type(view.get('#global-limit'), '0')
      await view.click(view.button('Save limit'))
      await view.type(view.get('#global-limit'), '10000')
      await view.click(view.button('Save limit'))

      expect(owner.setSetting.mock.calls).toEqual([
        ['ai_daily_global_limit', 0],
        ['ai_daily_global_limit', 10000],
      ])
    })

    it('says something went wrong when the settings cannot be loaded', async () => {
      const view = await open(<SettingsSection />, fakeOwner(), {
        getSettings: vi.fn(() => Promise.reject(new Error('offline'))),
      })
      expect(view.messages).toEqual([GENERIC])
      expect(view.query('#global-limit')).toBeNull()
    })
  })

  describe('Recent admin actions', () => {
    it('says so while empty', async () => {
      const view = await open(<ActionsSection />, fakeOwner())
      expect(view.text()).toContain('Nothing yet.')
    })

    it('describes each action in plain words', async () => {
      const at = '2026-12-06T10:00:00Z'
      const owner = fakeOwner({
        listRecentActions: async () => [
          { createdAt: at, action: 'setting', target: 'wall_enabled', detail: { value: false } },
          { createdAt: at, action: 'setting', target: null, detail: { value: 5 } },
          { createdAt: at, action: 'feedback_status', target: '4', detail: { status: 'done' } },
          { createdAt: at, action: 'block', target: 'x', detail: {} },
          { createdAt: at, action: 'delete', target: 'x', detail: {} },
          { createdAt: at, action: 'something_new', target: null, detail: {} },
        ],
      })
      const view = await open(<ActionsSection />, owner)

      expect(view.text()).toContain('Changed a switch: wall_enabled is now false')
      expect(view.text()).toContain('Changed a switch: switch is now 5')
      expect(view.text()).toContain('Updated a feedback status to done')
      expect(view.text()).toContain('Blocked an account')
      expect(view.text()).toContain('Deleted an account')
      expect(view.text()).toContain('something_new')
      expect(view.text()).toContain(new Date(at).toLocaleString())
    })

    it('says something went wrong when the actions cannot be loaded', async () => {
      const owner = fakeOwner({ listRecentActions: vi.fn(() => Promise.reject(new Error('offline'))) })
      const view = await open(<ActionsSection />, owner)
      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Loading...')
    })
  })

  describe('InsightsSection', () => {
    it('renders weekly active users, challenge completion rates, wall stats and AI costs', async () => {
      const owner = fakeOwner({
        getInsights: async () => ({
          weeklyActive: [
            { weekStart: '2026-12-07', activeUsers: 1, stepsCompleted: 1 },
            { weekStart: '2026-12-14', activeUsers: 4, stepsCompleted: 12 },
          ],
          challenges: [
            { id: 'c1', title: 'Walk daily', totalRuns: 4, activeRuns: 1, completedRuns: 3 },
            { id: 'c2', title: 'Read daily', totalRuns: 0, activeRuns: 0, completedRuns: 0 },
          ],
          wallLast30d: { notesPosted: 6, reactions: { heart: 5, strong: 3, thanks: 2 } },
          aiLast30d: [{ weekStart: '2026-12-14', requests: 10, errors: 1, estimatedUsd: 0.005 }],
        }),
      })
      const view = await open(<InsightsSection />, owner)

      expect(view.text()).toContain('1 person · 1 step')
      expect(view.text()).toContain('4 people · 12 steps')
      expect(view.text()).toContain('Walk daily')
      expect(view.text()).toContain('3/4 completed (75%) · 1 active')
      expect(view.text()).toContain('0/0 completed (0%) · 0 active')
      expect(view.text()).toContain('6 notes posted · 10 reactions (Heart 5, Strong 3, Thanks 2)')
      expect(view.text()).toContain('10 requests · 1 errors · $0.0050')
    })

    it('shows empty states and reports load failures', async () => {
      const empty = await open(<InsightsSection />, fakeOwner())
      expect(empty.text()).toContain('No weekly data yet.')
      expect(empty.text()).toContain('No challenges yet.')
      expect(empty.text()).toContain('No AI requests yet.')
      empty.unmount()

      const broken = await open(
        <InsightsSection />,
        fakeOwner({ getInsights: vi.fn(() => Promise.reject(new Error('offline'))) }),
      )
      expect(broken.messages).toEqual([GENERIC])
      expect(broken.text()).toContain('Loading insights...')
    })
  })
})
