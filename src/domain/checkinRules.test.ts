import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import { checkInToChallenge, UserError } from './actions'

const TODAY = '2026-12-07'

describe('checking in to a challenge', () => {
  beforeEach(() => localStorage.removeItem(LOCAL_STORAGE_KEY))

  async function setup(startDay: string) {
    const repo = createLocalRepo('checkin-rules', 'UTC')
    const challenge = (await repo.listChallenges())[0]
    const run = await repo.enroll(challenge.id, startDay, {
      durationDays: challenge.durationDays,
      xpReward: challenge.xpReward,
    })
    return { repo, run }
  }

  it('refuses a run that does not exist', async () => {
    const { repo } = await setup(TODAY)
    await expect(checkInToChallenge(repo, 'no-such-run', TODAY)).rejects.toThrow('This challenge is no longer active.')
  })

  it('refuses a run that has ended', async () => {
    const { repo, run } = await setup(TODAY)
    await repo.setEnrollmentStatus(run.id, 'ended')
    await expect(checkInToChallenge(repo, run.id, TODAY)).rejects.toThrow('This challenge is no longer active.')
  })

  it('refuses a day before the run starts', async () => {
    const { repo, run } = await setup('2026-12-09')
    const error = await checkInToChallenge(repo, run.id, TODAY).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UserError)
    expect((error as Error).message).toBe('Today is outside this challenge window.')
    expect(await repo.listCheckins()).toEqual([])
  })

  it('counts a second check-in on the same day only once, without adding XP twice', async () => {
    const { repo, run } = await setup(TODAY)
    await checkInToChallenge(repo, run.id, TODAY)
    const xpAfterFirst = (await repo.getProfile()).xp

    expect(await checkInToChallenge(repo, run.id, TODAY, 'again')).toEqual([])

    expect(await repo.listCheckins()).toHaveLength(1)
    expect((await repo.getProfile()).xp).toBe(xpAfterFirst)
  })
})
