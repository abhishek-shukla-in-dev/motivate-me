import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { UserError } from '../domain/actions'
import { mountPage, type Mounted } from '../test/pageHarness'
import { WallPage } from './WallPage'

const TODAY = '2026-12-09'
const GENERIC = 'Something went wrong. Please try again.'

describe('WallPage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  function newRepo(): Repo {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    return createLocalRepo('page-test', 'UTC')
  }

  function broken(base: Repo, methods: Partial<Record<keyof Repo, unknown>>): Repo {
    return Object.assign(Object.create(base) as Repo, methods)
  }

  async function open(repo: Repo = newRepo(), wallEnabled = true) {
    page = await mountPage(<WallPage />, { repo, fresh: false, today: TODAY, settings: { wallEnabled } })
    return page
  }

  const body = (view: Mounted) => view.get<HTMLTextAreaElement>('#note-body')
  const postForm = (view: Mounted) => body(view).closest('form') as HTMLFormElement

  describe('while the wall is open', () => {
    it('takes new notes, with three a day', async () => {
      const view = await open()
      expect(view.query('#note-body')).not.toBeNull()
      expect(view.text()).not.toContain('The wall is resting')
      expect(view.text()).toContain('3 of 3 left today')
      expect(view.text()).not.toContain('No notes yet.')
      // The wall starts with a few welcome notes, each with a Report button.
      expect(view.container.querySelectorAll('button[aria-label="Report this note"]').length).toBeGreaterThan(0)
    })

    it('invites the first note when the wall is empty', async () => {
      const view = await open(broken(newRepo(), { listCheerNotes: async () => [] }))
      expect(view.text()).toContain('No notes yet. Be the first.')
    })

    it('counts the letters as someone types, and only lets a real note be posted', async () => {
      const view = await open()
      const post = () => view.button('Post anonymously') as HTMLButtonElement

      expect(view.text()).toContain('0/140')
      expect(post().disabled).toBe(true)

      await view.type(body(view), '   ')
      expect(post().disabled).toBe(true)

      await view.type(body(view), 'You can do it')
      expect(view.text()).toContain('13/140')
      expect(post().disabled).toBe(false)
    })

    it('posts a note, clears the box, shows it on the wall and counts it', async () => {
      const repo = newRepo()
      const view = await open(repo)

      await view.type(body(view), '  You can   do it  ')
      await view.submit(postForm(view))

      expect(view.messages).toEqual(['Thanks for lifting someone up.'])
      expect(body(view).value).toBe('')
      expect(view.text()).toContain('“You can do it”')
      expect(view.text()).toContain('2 of 3 left today')
      expect(view.refreshes.profile).toBe(1)
      expect(await repo.countMyNotes(TODAY)).toBe(1)
      expect((await repo.listBadges()).map((b) => b.key)).toContain('first_note')
    })

    it('stops at three notes a day, and says so if the form is submitted anyway', async () => {
      const repo = newRepo()
      for (const text of ['One', 'Two', 'Three']) await repo.postNote(text, TODAY)
      const view = await open(repo)

      expect(view.text()).toContain('0 of 3 left today')
      expect((view.button('Post anonymously') as HTMLButtonElement).disabled).toBe(true)

      await view.type(body(view), 'Four')
      await view.submit(postForm(view))

      expect(view.messages).toEqual(['You can post 3 notes a day. Thanks for spreading kindness.'])
      expect(await repo.countMyNotes(TODAY)).toBe(3)
    })

    it('turns away an unkind note and keeps what was typed so it can be reworded', async () => {
      const repo = newRepo()
      const view = await open(repo)

      await view.type(body(view), 'you are an idiot')
      await view.submit(postForm(view))

      expect(view.messages).toEqual(['Please keep it kind. Try different wording.'])
      expect(body(view).value).toBe('you are an idiot')
      expect(await repo.countMyNotes(TODAY)).toBe(0)
      expect(view.refreshes.profile).toBe(0)
    })

    it('says something went wrong when the note cannot be saved', async () => {
      const base = newRepo()
      const view = await open(broken(base, { postNote: () => Promise.reject(new Error('offline')) }))

      await view.type(body(view), 'Keep going')
      await view.submit(postForm(view))

      expect(view.messages).toEqual([GENERIC])
      expect(body(view).value).toBe('Keep going')
    })
  })

  describe('reporting', () => {
    it('reports a note once, and then shows it as reported', async () => {
      const repo = newRepo()
      await repo.postNote('Someone else wrote this', TODAY)
      const view = await open(repo)

      const report = view.get<HTMLButtonElement>('button[aria-label="Report this note"]')
      expect(report.textContent).toBe('Report')

      await view.click(report)

      const after = view.get<HTMLButtonElement>('button[aria-label="Report this note"]')
      expect(after.textContent).toBe('Reported')
      expect(after.disabled).toBe(true)
      expect(view.messages).toEqual(['Thanks. We review reported notes.'])
    })

    it('says something went wrong when the report cannot be sent, and lets the person try again', async () => {
      const repo = newRepo()
      await repo.postNote('Someone else wrote this', TODAY)
      const view = await open(broken(repo, { reportNote: () => Promise.reject(new Error('offline')) }))

      await view.click(view.get('button[aria-label="Report this note"]'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.get<HTMLButtonElement>('button[aria-label="Report this note"]').disabled).toBe(false)
    })
  })

  describe('reactions', () => {
    const reactionButton = (view: Mounted, label: string, index = 0) =>
      view.container.querySelectorAll<HTMLButtonElement>(`li button[aria-label^="${label}"]`)[index]

    it('offers Heart, Strong and Thanks on every note, none pressed, with no counts yet', async () => {
      const view = await open()
      const notes = view.container.querySelectorAll('ul > li')
      expect(notes.length).toBeGreaterThan(0)
      for (const note of notes) {
        const buttons = [...note.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Reactions"] button')]
        expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Heart, 0', 'Strong, 0', 'Thanks, 0'])
        expect(buttons.every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true)
        expect(note.textContent).not.toMatch(/\d$/)
      }
    })

    it('reacts, shows the count and the pressed state, and takes it back with a second press', async () => {
      const view = await open()

      await view.click(reactionButton(view, 'Heart'))
      expect(reactionButton(view, 'Heart').getAttribute('aria-label')).toBe('Heart, 1')
      expect(reactionButton(view, 'Heart').getAttribute('aria-pressed')).toBe('true')
      expect(reactionButton(view, 'Heart').textContent).toBe('Heart1')
      expect(reactionButton(view, 'Strong').getAttribute('aria-pressed')).toBe('false')
      expect(view.messages).toEqual([])

      await view.click(reactionButton(view, 'Heart'))
      expect(reactionButton(view, 'Heart').getAttribute('aria-label')).toBe('Heart, 0')
      expect(reactionButton(view, 'Heart').getAttribute('aria-pressed')).toBe('false')
    })

    it('keeps each note\'s reactions to itself', async () => {
      const view = await open()
      await view.click(reactionButton(view, 'Thanks', 1))
      expect(reactionButton(view, 'Thanks', 0).getAttribute('aria-pressed')).toBe('false')
      expect(reactionButton(view, 'Thanks', 1).getAttribute('aria-pressed')).toBe('true')
      expect(reactionButton(view, 'Thanks', 2).getAttribute('aria-pressed')).toBe('false')
    })

    it('shows reactions that were already there when the wall opens', async () => {
      const repo = newRepo()
      const [note] = await repo.listCheerNotes()
      await repo.toggleReaction(note.id, 'strong')
      const view = await open(repo)
      expect(reactionButton(view, 'Strong').getAttribute('aria-label')).toBe('Strong, 1')
      expect(reactionButton(view, 'Strong').getAttribute('aria-pressed')).toBe('true')
    })

    it('tells the person when the daily limit is reached, in the database\'s words', async () => {
      const limit = new UserError('You have reacted a lot today. Come back tomorrow.')
      const view = await open(broken(newRepo(), { toggleReaction: () => Promise.reject(limit) }))
      await view.click(reactionButton(view, 'Heart'))
      expect(view.messages).toEqual(['You have reacted a lot today. Come back tomorrow.'])
    })

    it('says something went wrong when a reaction cannot be saved, and leaves it unpressed', async () => {
      const view = await open(broken(newRepo(), { toggleReaction: () => Promise.reject(new Error('offline')) }))
      await view.click(reactionButton(view, 'Heart'))
      expect(view.messages).toEqual([GENERIC])
      expect(reactionButton(view, 'Heart').getAttribute('aria-pressed')).toBe('false')
    })

    it('says something went wrong when the person\'s own reactions cannot be read', async () => {
      const view = await open(broken(newRepo(), { listMyReactions: () => Promise.reject(new Error('offline')) }))
      expect(view.messages).toEqual([GENERIC])
    })
  })

  describe('while the owner has paused the wall', () => {
    it('stops taking notes, but still shows the wall', async () => {
      const repo = newRepo()
      await repo.postNote('Still readable', TODAY)
      const view = await open(repo, false)

      expect(view.query('#note-body')).toBeNull()
      expect(view.text()).toContain('The wall is resting')
      expect(view.text()).toContain('New notes are paused for now. You can still read the wall.')
      expect(view.text()).toContain('The wall')
      expect(view.text()).toContain('“Still readable”')
    })
  })

  it('says something went wrong when the wall cannot be loaded', async () => {
    const view = await open(broken(newRepo(), { listCheerNotes: () => Promise.reject(new Error('offline')) }))
    expect(view.messages).toEqual([GENERIC])
    expect(view.text()).toContain('No notes yet. Be the first.')
  })
})
