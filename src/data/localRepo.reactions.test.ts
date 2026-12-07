import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../domain/actions'
import { MAX_REACTIONS_PER_DAY } from '../domain/moderation'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './localRepo'

describe('local repo: wall reactions', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-07T10:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  const repo = () => createLocalRepo('react-user', 'UTC')

  async function manyNotes(r: ReturnType<typeof repo>, count: number) {
    const ids: string[] = []
    for (let i = 0; i < count; i++) ids.push((await r.postNote(`Note ${i}`, `2030-01-${String((i % 28) + 1).padStart(2, '0')}`)).id)
    return ids
  }

  it('starts every note with no reactions', async () => {
    const notes = await repo().listCheerNotes()
    expect(notes.length).toBeGreaterThan(0)
    expect(notes.every((n) => n.reactions.heart === 0 && n.reactions.strong === 0 && n.reactions.thanks === 0)).toBe(true)
  })

  it('counts each kind separately and turns a reaction off with a second press', async () => {
    const r = repo()
    const [note] = await r.listCheerNotes()

    expect(await r.toggleReaction(note.id, 'heart')).toBe(true)
    expect(await r.toggleReaction(note.id, 'strong')).toBe(true)
    expect((await r.listCheerNotes()).find((n) => n.id === note.id)?.reactions).toEqual({ heart: 1, strong: 1, thanks: 0 })

    expect(await r.toggleReaction(note.id, 'heart')).toBe(false)
    expect((await r.listCheerNotes()).find((n) => n.id === note.id)?.reactions).toEqual({ heart: 0, strong: 1, thanks: 0 })
  })

  it('lists only the reactions on the notes asked about', async () => {
    const r = repo()
    const [first, second] = await r.listCheerNotes()
    await r.toggleReaction(first.id, 'heart')
    await r.toggleReaction(second.id, 'thanks')

    const notes = await r.listCheerNotes()
    expect(notes.find((n) => n.id === first.id)?.reactions).toEqual({ heart: 1, strong: 0, thanks: 0 })
    expect(notes.find((n) => n.id === second.id)?.reactions).toEqual({ heart: 0, strong: 0, thanks: 1 })
    expect(notes.filter((n) => n.id !== first.id && n.id !== second.id).every((n) => n.reactions.heart === 0)).toBe(true)

    expect(await r.listMyReactions([first.id])).toEqual([{ noteId: first.id, kind: 'heart' }])
    expect(await r.listMyReactions([])).toEqual([])
    expect(await r.listMyReactions(['unknown'])).toEqual([])
  })

  it('refuses a missing note, a hidden note and an unknown kind', async () => {
    const r = repo()
    await expect(r.toggleReaction('missing', 'heart')).rejects.toThrow('That note is not available.')
    await expect(r.toggleReaction('missing', 'heart')).rejects.toBeInstanceOf(UserError)

    const [note] = await r.listCheerNotes()
    await r.addXp(0) // saves the state, so it can be edited below
    await expect(r.toggleReaction(note.id, 'angry' as never)).rejects.toThrow('That reaction is not available.')

    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    state.notes.find((n: { id: string }) => n.id === note.id).hidden = true
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))
    await expect(r.toggleReaction(note.id, 'heart')).rejects.toThrow('That note is not available.')
  })

  it('allows 60 new reactions a day, refuses the 61st, and lets one be taken back at the limit', async () => {
    const r = repo()
    const ids = await manyNotes(r, 61)
    expect(MAX_REACTIONS_PER_DAY).toBe(60)

    for (const id of ids.slice(0, 60)) expect(await r.toggleReaction(id, 'heart')).toBe(true)
    await expect(r.toggleReaction(ids[60], 'heart')).rejects.toThrow('You have reacted a lot today. Come back tomorrow.')

    expect(await r.toggleReaction(ids[0], 'heart')).toBe(false)
    expect(await r.toggleReaction(ids[60], 'heart')).toBe(true)
  })

  it('starts the count again the next day', async () => {
    const r = repo()
    const ids = await manyNotes(r, 61)
    for (const id of ids.slice(0, 60)) await r.toggleReaction(id, 'heart')

    vi.setSystemTime(new Date('2026-12-08T00:00:01.000Z'))
    expect(await r.toggleReaction(ids[60], 'heart')).toBe(true)
  })

  it('works with a saved state from before reactions existed', async () => {
    const r = repo()
    const [note] = await r.listCheerNotes()
    await r.addXp(0) // saves the state, so it can be edited below
    const state = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!)
    delete state.reactions
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))

    expect(await r.listMyReactions([note.id])).toEqual([])
    expect((await r.listCheerNotes())[0].reactions).toEqual({ heart: 0, strong: 0, thanks: 0 })
    expect(await r.toggleReaction(note.id, 'thanks')).toBe(true)
  })
})
