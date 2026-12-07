import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { enrollInChallenge } from '../domain/actions'
import { mountPage, type Mounted } from '../test/pageHarness'
import { ChallengesPage } from './ChallengesPage'

const TODAY = '2026-12-07'
const GENERIC = 'Something went wrong. Please try again.'

describe('ChallengesPage when things go wrong', () => {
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
    return createLocalRepo('challenge-errors', 'UTC')
  }

  function broken(base: Repo, methods: Partial<Record<keyof Repo, unknown>>): Repo {
    return Object.assign(Object.create(base) as Repo, methods)
  }

  async function open(repo: Repo) {
    page = await mountPage(<ChallengesPage />, { repo, fresh: false, today: TODAY })
    return page
  }

  it('says something went wrong, and keeps showing Loading, when the challenges cannot be loaded', async () => {
    const view = await open(broken(newRepo(), { listChallenges: () => Promise.reject(new Error('offline')) }))
    expect(view.messages).toEqual([GENERIC])
    expect(view.text()).toContain('Loading...')
  })

  it('says something went wrong when joining fails, and does not refresh progress', async () => {
    const repo = newRepo()
    const view = await open(broken(repo, { enroll: () => Promise.reject(new Error('offline')) }))

    await view.click(view.button('Join challenge'))

    expect(view.messages).toEqual([GENERIC])
    expect(view.refreshes.profile).toBe(0)
    expect(await repo.listEnrollments()).toEqual([])
  })

  it('joins, tells the person, and refreshes their progress', async () => {
    const repo = newRepo()
    const view = await open(repo)
    const [first] = (await repo.listChallenges()).sort((a, b) => a.title.localeCompare(b.title))

    await view.click(view.button('Join challenge'))

    expect(view.messages).toEqual([`Enrolled in ${first.title}. Day 1 starts today.`])
    expect(view.refreshes.profile).toBe(1)
    expect(view.text()).toContain('Your challenges (1 of 3)')
  })

  it('keeps the note and explains when a check-in is refused', async () => {
    const repo = newRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    const view = await open(broken(repo, { checkIn: () => Promise.reject(new Error('offline')) }))

    await view.click(view.button('Check in for today'))
    await view.type(view.get('textarea'), 'A long day')
    await view.submit(view.get('form'))

    expect(view.messages).toEqual([GENERIC])
    expect(view.get<HTMLTextAreaElement>('textarea').value).toBe('A long day')
    expect((view.button('Check in') as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows the reason when the challenge ended before the check-in', async () => {
    const repo = newRepo()
    const run = await enrollInChallenge(repo, 'read-10', TODAY)
    const view = await open(repo)

    await view.click(view.button('Check in for today'))
    await repo.setEnrollmentStatus(run.id, 'ended')
    await view.submit(view.get('form'))

    expect(view.messages).toEqual(['This challenge is no longer active.'])
  })

  it('shows a run whose challenge has since been retired, and says so', async () => {
    const repo = newRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    const real = await repo.listChallenges()
    const view = await open(
      broken(repo, { listChallenges: async () => real.filter((c) => c.id !== 'read-10') }),
    )

    expect(view.text()).toContain('A challenge that is no longer offered')
    expect(view.hasButton('Check in for today')).toBe(true)
  })

  it('says so when every challenge is already running', async () => {
    const repo = newRepo()
    const real = await repo.listChallenges()
    const one = real.slice(0, 1)
    await enrollInChallenge(repo, one[0].id, TODAY)
    const view = await open(broken(repo, { listChallenges: async () => one }))

    expect(view.text()).toContain('You are in every challenge we have right now.')
  })

  it('offers a finished challenge again, marked Completed', async () => {
    const repo = newRepo()
    const [first] = (await repo.listChallenges()).sort((a, b) => a.title.localeCompare(b.title))
    const run = await enrollInChallenge(repo, first.id, TODAY)
    await repo.setEnrollmentStatus(run.id, 'completed')
    const view = await open(repo)

    expect(view.hasButton('Take it on again')).toBe(true)
    expect(view.text()).toContain('Completed')
  })
})
