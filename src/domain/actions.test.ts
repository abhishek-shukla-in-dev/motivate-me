import { beforeEach, describe, expect, it } from 'vitest'
import { LOCAL_STORAGE_KEY, createLocalRepo } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { MAX_NOTES_PER_DAY } from './moderation'
import { XP } from './progress'
import {
  addTinyStep,
  checkInToChallenge,
  completeTinyStep,
  enrollInChallenge,
  postCheerNote,
  reportCheerNote,
  requestNewBoost,
  skipOnboarding,
  startFirstWin,
  toggleFavoriteBoost,
  UserError,
} from './actions'
import { STARTER_GOALS } from '../data/starterGoals'
import { MAX_NEW_BOOSTS_PER_DAY } from './boost'

const TODAY = '2026-12-06'
const USER = 'user-test'

function freshRepo(): Repo {
  return createLocalRepo(USER, 'UTC')
}

async function xp(repo: Repo): Promise<number> {
  return (await repo.getProfile()).xp
}

async function newGoalStep(repo: Repo, day = TODAY) {
  const goal = await repo.createGoal('Write the report')
  return repo.addStep(goal.id, 'Open the document', day)
}

describe('actions on local repo', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
  })

  it('completing a tiny step awards XP and the first-step badge once', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)

    const awarded = await completeTinyStep(repo, step.id, TODAY)
    expect(awarded).toEqual(['first_step'])
    expect(await xp(repo)).toBe(XP.TINY_STEP)

    // Completing again is a no-op: no extra XP, no duplicate badge.
    await completeTinyStep(repo, step.id, TODAY)
    expect(await xp(repo)).toBe(XP.TINY_STEP)
    expect((await repo.listBadges()).map((b) => b.key)).toEqual(['first_step'])
  })

  it('refuses to complete a step scheduled for another day', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo, '2026-12-05')
    await expect(completeTinyStep(repo, step.id, TODAY)).rejects.toBeInstanceOf(UserError)
  })

  it('rejects empty and overlong tiny steps', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Goal')
    await expect(addTinyStep(repo, goal.id, '   ', TODAY)).rejects.toBeInstanceOf(UserError)
    await expect(addTinyStep(repo, goal.id, 'x'.repeat(121), TODAY)).rejects.toBeInstanceOf(UserError)
  })

  it('completes a 7-day challenge after seven check-ins and awards bonus XP', async () => {
    const repo = freshRepo()
    const enrollment = await enrollInChallenge(repo, 'read-10', TODAY).then(() =>
      repo.listEnrollments().then((list) => list[0]),
    )

    let day = TODAY
    for (let i = 0; i < 7; i++) {
      await checkInToChallenge(repo, enrollment.id, day)
      day = nextDay(day)
    }

    const done = (await repo.listEnrollments())[0]
    expect(done.status).toBe('completed')
    expect(await xp(repo)).toBe(7 * XP.CHECKIN + 100)
    expect((await repo.listBadges()).map((b) => b.key)).toContain('challenge_complete')
  })

  it('does not double-count a repeat check-in on the same day', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'walk-20', TODAY)
    const enrollment = (await repo.listEnrollments())[0]
    await checkInToChallenge(repo, enrollment.id, TODAY)
    await checkInToChallenge(repo, enrollment.id, TODAY)
    expect(await xp(repo)).toBe(XP.CHECKIN)
  })

  it('ends a challenge whose window passed and allows re-enrolling', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'walk-20', TODAY)
    const first = (await repo.listEnrollments())[0]

    // Eight days later the 7-day window is over.
    await enrollInChallenge(repo, 'walk-20', '2026-12-14')
    const enrollments = await repo.listEnrollments()
    expect(enrollments.find((e) => e.id === first.id)?.status).toBe('ended')
    expect(enrollments.filter((e) => e.status === 'active')).toHaveLength(1)
  })

  it('blocks a second active enrollment in the same challenge', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    await expect(enrollInChallenge(repo, 'read-10', TODAY)).rejects.toBeInstanceOf(UserError)
  })

  it('limits cheer notes to the daily cap and rejects unkind wording', async () => {
    const repo = freshRepo()
    for (let i = 0; i < MAX_NOTES_PER_DAY; i++) {
      await postCheerNote(repo, `Note number ${i}`, TODAY)
    }
    await expect(postCheerNote(repo, 'One more', TODAY)).rejects.toBeInstanceOf(UserError)
    await expect(postCheerNote(repo, 'you are stupid', '2026-12-07')).rejects.toBeInstanceOf(UserError)
  })

  it('counts a user report only once', async () => {
    const repo = freshRepo()
    const [seed] = await repo.listCheerNotes()
    await reportCheerNote(repo, seed.id)
    await reportCheerNote(repo, seed.id)
    const after = (await repo.listCheerNotes()).find((n) => n.id === seed.id)
    expect(after?.reportCount).toBe(1)
  })

  it('caps extra boost pulls per day', async () => {
    const repo = freshRepo()
    for (let i = 0; i < MAX_NEW_BOOSTS_PER_DAY; i++) {
      await requestNewBoost(repo, TODAY)
    }
    await expect(requestNewBoost(repo, TODAY)).rejects.toBeInstanceOf(UserError)
    expect(await repo.getBoostOffset(TODAY)).toBe(MAX_NEW_BOOSTS_PER_DAY)
  })

  it('earns the collector badge after five favorites', async () => {
    const repo = freshRepo()
    const boosts = (await repo.listBoosts()).slice(0, 5)
    for (const boost of boosts) {
      await toggleFavoriteBoost(repo, boost.id, TODAY)
    }
    expect((await repo.listBadges()).map((b) => b.key)).toContain('collector')
  })

  it('persists state across repo instances for the same user', async () => {
    await newGoalStep(freshRepo())
    expect(await freshRepo().listSteps()).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) ?? '{}').profile.id).toBe(USER)
  })
})

describe('guided first run', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
  })

  it('starts new users unonboarded', async () => {
    expect((await freshRepo().getProfile()).onboardedAt).toBeNull()
  })

  it('a starter creates a goal and one two-minute step for today', async () => {
    const repo = freshRepo()
    const starter = STARTER_GOALS[0]
    const step = await startFirstWin(repo, starter, TODAY)

    const goals = await repo.listGoals()
    expect(goals.map((g) => g.title)).toEqual([starter.title])
    expect(step.text).toBe(starter.firstStep)
    expect(step.scheduledFor).toBe(TODAY)
    expect(step.goalId).toBe(goals[0].id)
  })

  it('finishing the first step ends onboarding and keeps the first timestamp', async () => {
    const repo = freshRepo()
    const step = await startFirstWin(repo, STARTER_GOALS[1], TODAY)
    await completeTinyStep(repo, step.id, TODAY)
    const first = (await repo.getProfile()).onboardedAt
    expect(first).not.toBeNull()

    // A later completion does not move the timestamp.
    const goal = await repo.createGoal('Another goal')
    const second = await repo.addStep(goal.id, 'Second step', TODAY)
    await completeTinyStep(repo, second.id, TODAY)
    expect((await repo.getProfile()).onboardedAt).toBe(first)
  })

  it('skipping ends onboarding without creating anything', async () => {
    const repo = freshRepo()
    await skipOnboarding(repo)
    expect((await repo.getProfile()).onboardedAt).not.toBeNull()
    expect(await repo.listGoals()).toHaveLength(0)
  })

  it('rejects a starter with an empty first step', async () => {
    const repo = freshRepo()
    await expect(startFirstWin(repo, { title: 'Goal', firstStep: '  ' }, TODAY)).rejects.toBeInstanceOf(
      UserError,
    )
  })
})

function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}
