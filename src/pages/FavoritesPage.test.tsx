import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { UserError } from '../domain/actions'
import { mountPage, type Mounted } from '../test/pageHarness'
import { FavoritesPage } from './FavoritesPage'

describe('FavoritesPage', () => {
  let page: Mounted | undefined
  let repo: Repo

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    repo = createLocalRepo('page-test', 'UTC')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  it('explains how to fill the page while there are no favorites', async () => {
    page = await mountPage(<FavoritesPage />, { repo, fresh: false })
    expect(page.text()).toContain('Save a Daily Boost or Wall note you love and it will show up here.')
    expect(page.hasButton('Remove')).toBe(false)
  })

  it('lists exactly the boosts that were saved, with a Remove button for each', async () => {
    const boosts = await repo.listBoosts()
    await repo.toggleFavorite(boosts[0].id)
    await repo.toggleFavorite(boosts[2].id)

    page = await mountPage(<FavoritesPage />, { repo, fresh: false })

    expect(page.text()).toContain(boosts[0].text)
    expect(page.text()).toContain(boosts[2].text)
    expect(page.text()).not.toContain(boosts[1].text)
    expect(page.container.querySelectorAll('li')).toHaveLength(2)
    expect(page.container.querySelectorAll('button')).toHaveLength(2)
  })

  it('removes a favorite, updates the list and refreshes the profile', async () => {
    const boosts = await repo.listBoosts()
    await repo.toggleFavorite(boosts[0].id)
    await repo.toggleFavorite(boosts[1].id)
    page = await mountPage(<FavoritesPage />, { repo, fresh: false })

    await page.click(page.container.querySelector('li button') as HTMLElement)

    expect(await repo.listFavoriteIds()).toEqual([boosts[1].id])
    expect(page.text()).not.toContain(boosts[0].text)
    expect(page.text()).toContain(boosts[1].text)
    expect(page.refreshes.profile).toBe(1)
    expect(page.messages).toEqual([])
  })

  it('goes back to the empty message after the last favorite is removed', async () => {
    const [boost] = await repo.listBoosts()
    await repo.toggleFavorite(boost.id)
    page = await mountPage(<FavoritesPage />, { repo, fresh: false })

    await page.click(page.button('Remove'))

    expect(page.text()).toContain('Save a Daily Boost or Wall note you love')
  })

  it('lists starred wall notes and lets the person remove them', async () => {
    const [note] = await repo.listCheerNotes()
    await repo.toggleFavoriteNote(note.id)
    page = await mountPage(<FavoritesPage />, { repo, fresh: false })

    expect(page.text()).toContain('Wall notes')
    expect(page.text()).toContain(note.body)

    await page.click(page.button('Remove'))
    expect(await repo.listFavoriteNoteIds()).toEqual([])
    expect(page.text()).toContain('Save a Daily Boost or Wall note you love')
  })

  it('keeps the favorite and says so when removing fails', async () => {
    const [boost] = await repo.listBoosts()
    await repo.toggleFavorite(boost.id)
    const broken = Object.assign(Object.create(repo) as Repo, {
      toggleFavorite: () => Promise.reject(new Error('offline')),
    })
    page = await mountPage(<FavoritesPage />, { repo: broken, fresh: false })

    await page.click(page.button('Remove'))

    expect(page.messages).toEqual(['Something went wrong. Please try again.'])
    expect(page.text()).toContain(boost.text)
    expect(page.refreshes.profile).toBe(0)
  })

  it('shows the message written for people when the favorites cannot be loaded', async () => {
    const broken = Object.assign(Object.create(repo) as Repo, {
      listFavoriteIds: () => Promise.reject(new UserError('Favorites are resting.')),
    })
    page = await mountPage(<FavoritesPage />, { repo: broken, fresh: false })

    expect(page.messages).toEqual(['Favorites are resting.'])
    expect(page.text()).toContain('Save a Daily Boost or Wall note you love')
  })
})
