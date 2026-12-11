import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_STORAGE_KEY, createLocalRepo } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { MAX_NOTES_PER_DAY } from './moderation'
import { XP } from './progress'
import {
  addRepeatingStep,
  addTinyStep,
  checkInToChallenge,
  completeTinyStep,
  editTinyStep,
  enrollInChallenge,
  finishGoal,
  loadTodayBoost,
  MAX_ACTIVE_CHALLENGES,
  MAX_CHECKIN_NOTE_LENGTH,
  moveStepToToday,
  moveStepsToToday,
  postCheerNote,
  reactToCheerNote,
  removeTinyStep,
  renameGoalTitle,
  restoreRemovedStep,
  reportCheerNote,
  saveBoostThemes,
  setGoalTargetDay,
  sendFeedback,
  requestNewBoost,
  skipOnboarding,
  snoozeStepToTomorrow,
  startFirstWin,
  syncBadges,
  syncRepeatingSteps,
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

  it('lets a person be in three challenges at once, but not a fourth', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    await enrollInChallenge(repo, 'walk-20', TODAY)
    await enrollInChallenge(repo, 'gratitude-1', TODAY)
    expect(MAX_ACTIVE_CHALLENGES).toBe(3)
    await expect(enrollInChallenge(repo, 'water-8', TODAY)).rejects.toThrow(/3 challenges at a time/)
    const active = (await repo.listEnrollments()).filter((e) => e.status === 'active')
    expect(active).toHaveLength(3)
  })

  it('frees a slot when a run ends or is completed', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    await enrollInChallenge(repo, 'walk-20', TODAY)
    await enrollInChallenge(repo, 'gratitude-1', TODAY)
    // Eight days on, all three windows have passed, so they no longer count.
    await enrollInChallenge(repo, 'water-8', '2026-12-14')
    const active = (await repo.listEnrollments()).filter((e) => e.status === 'active')
    expect(active.map((e) => e.challengeId)).toEqual(['water-8'])
  })

  it('keeps an optional check-in note, trimmed, and ignores a blank one', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    const enrollment = (await repo.listEnrollments())[0]
    await checkInToChallenge(repo, enrollment.id, TODAY, '  Read two chapters  ')
    await checkInToChallenge(repo, enrollment.id, nextDay(TODAY), '   ')
    await checkInToChallenge(repo, enrollment.id, nextDay(nextDay(TODAY)))
    const checkins = await repo.listCheckins()
    expect(checkins.map((c) => c.note)).toEqual(['Read two chapters', undefined, undefined])
  })

  it('rejects an overlong check-in note without checking in or awarding XP', async () => {
    const repo = freshRepo()
    await enrollInChallenge(repo, 'read-10', TODAY)
    const enrollment = (await repo.listEnrollments())[0]
    await expect(
      checkInToChallenge(repo, enrollment.id, TODAY, 'x'.repeat(MAX_CHECKIN_NOTE_LENGTH + 1)),
    ).rejects.toBeInstanceOf(UserError)
    expect(await repo.listCheckins()).toHaveLength(0)
    expect(await xp(repo)).toBe(0)
    await checkInToChallenge(repo, enrollment.id, TODAY, 'x'.repeat(MAX_CHECKIN_NOTE_LENGTH))
    expect(await repo.listCheckins()).toHaveLength(1)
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

describe('managing steps and goals', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
  })

  it('edits the text of an unfinished step and tidies whitespace', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)
    await editTinyStep(repo, step.id, '  Open   the   outline ')
    expect((await repo.listSteps())[0].text).toBe('Open the outline')
  })

  it('rejects empty or overlong edits and leaves the step unchanged', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)
    await expect(editTinyStep(repo, step.id, '   ')).rejects.toBeInstanceOf(UserError)
    await expect(editTinyStep(repo, step.id, 'x'.repeat(121))).rejects.toBeInstanceOf(UserError)
    expect((await repo.listSteps())[0].text).toBe('Open the document')
  })

  it('removes an unfinished step', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)
    await removeTinyStep(repo, step.id)
    expect(await repo.listSteps()).toHaveLength(0)
  })

  it('restores a removed step with the same text, goal and day', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo, '2026-12-05')
    await removeTinyStep(repo, step.id)
    expect(await repo.listSteps()).toHaveLength(0)

    await restoreRemovedStep(repo, step)
    const [back] = await repo.listSteps()
    expect(back.text).toBe(step.text)
    expect(back.goalId).toBe(step.goalId)
    expect(back.scheduledFor).toBe('2026-12-05')
    expect(back.completedAt).toBeFalsy()
  })

  it('never edits, removes or moves a finished step', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)
    await completeTinyStep(repo, step.id, TODAY)

    await expect(editTinyStep(repo, step.id, 'Changed')).rejects.toBeInstanceOf(UserError)
    await expect(removeTinyStep(repo, step.id)).rejects.toBeInstanceOf(UserError)
    await expect(moveStepToToday(repo, step.id, nextDay(TODAY))).rejects.toBeInstanceOf(UserError)

    const [kept] = await repo.listSteps()
    expect(kept.text).toBe('Open the document')
    expect(kept.scheduledFor).toBe(TODAY)
    expect(kept.completedAt).not.toBeNull()
  })

  it('the repo itself also refuses to touch a finished step', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo)
    await completeTinyStep(repo, step.id, TODAY)
    await repo.deleteStep(step.id)
    await repo.updateStepText(step.id, 'Changed')
    await repo.moveStep(step.id, nextDay(TODAY))
    const [kept] = await repo.listSteps()
    expect(kept.text).toBe('Open the document')
    expect(kept.scheduledFor).toBe(TODAY)
  })

  it('moving yesterday\'s step to today makes it completable today', async () => {
    const repo = freshRepo()
    const step = await newGoalStep(repo, '2026-12-05')
    await moveStepToToday(repo, step.id, TODAY)
    expect((await repo.listSteps())[0].scheduledFor).toBe(TODAY)
    await expect(completeTinyStep(repo, step.id, TODAY)).resolves.toEqual(['first_step'])
  })

  it('moves several steps and skips ones that are gone or finished', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Goal')
    const a = await repo.addStep(goal.id, 'A', '2026-12-04')
    const b = await repo.addStep(goal.id, 'B', '2026-12-05')
    const done = await repo.addStep(goal.id, 'Done', '2026-12-05')
    await completeTinyStep(repo, done.id, '2026-12-05')

    await moveStepsToToday(repo, [a.id, 'missing', done.id, b.id], TODAY)

    const byText = new Map((await repo.listSteps()).map((s) => [s.text, s.scheduledFor]))
    expect(byText.get('A')).toBe(TODAY)
    expect(byText.get('B')).toBe(TODAY)
    expect(byText.get('Done')).toBe('2026-12-05')
  })

  it('renames a goal, trimming it, and refuses empty names', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Old name')
    await renameGoalTitle(repo, goal.id, '  New   name ')
    expect((await repo.listGoals())[0].title).toBe('New name')
    await expect(renameGoalTitle(repo, goal.id, '  ')).rejects.toBeInstanceOf(UserError)
    await expect(renameGoalTitle(repo, goal.id, 'x'.repeat(121))).rejects.toBeInstanceOf(UserError)
    expect((await repo.listGoals())[0].title).toBe('New name')
  })

  it('archived goals can be listed and restored with their steps intact', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Goal')
    await repo.addStep(goal.id, 'Step', TODAY)
    await repo.archiveGoal(goal.id)
    expect(await repo.listGoals()).toHaveLength(0)
    expect((await repo.listArchivedGoals()).map((g) => g.id)).toEqual([goal.id])

    await repo.restoreGoal(goal.id)
    expect(await repo.listArchivedGoals()).toHaveLength(0)
    expect((await repo.listGoals()).map((g) => g.id)).toEqual([goal.id])
    expect(await repo.listSteps()).toHaveLength(1)
  })
})

describe('repeating steps', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
  })

  it('adding a repeating step creates a template and today\'s copy', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, ' Drink water ', TODAY)

    const templates = await repo.listRepeatingSteps()
    expect(templates.map((t) => t.text)).toEqual(['Drink water'])
    const steps = await repo.listSteps()
    expect(steps).toHaveLength(1)
    expect(steps[0]).toMatchObject({ scheduledFor: TODAY, repeatingId: templates[0].id })
  })

  it('creates the next day\'s copy once, however often it syncs', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)

    const tomorrow = nextDay(TODAY)
    await syncRepeatingSteps(repo, tomorrow)
    await syncRepeatingSteps(repo, tomorrow)
    await syncRepeatingSteps(repo, TODAY)

    const days = (await repo.listSteps()).map((s) => s.scheduledFor).sort()
    expect(days).toEqual([TODAY, tomorrow])
  })

  it('does not backfill days the app was not opened', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)
    await syncRepeatingSteps(repo, '2026-12-11')
    const days = (await repo.listSteps()).map((s) => s.scheduledFor).sort()
    expect(days).toEqual([TODAY, '2026-12-11'])
  })

  it('pauses repeats on an archived goal and resumes after restore', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)
    await repo.archiveGoal(goal.id)

    const tomorrow = nextDay(TODAY)
    await syncRepeatingSteps(repo, tomorrow)
    expect(await repo.listSteps()).toHaveLength(1)

    await repo.restoreGoal(goal.id)
    await syncRepeatingSteps(repo, tomorrow)
    expect(await repo.listSteps()).toHaveLength(2)
  })

  it('stopping a repeat keeps existing copies as plain steps and creates no more', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)
    const [template] = await repo.listRepeatingSteps()

    await repo.deleteRepeatingStep(template.id)
    await syncRepeatingSteps(repo, nextDay(TODAY))

    const steps = await repo.listSteps()
    expect(steps).toHaveLength(1)
    expect(steps[0].repeatingId ?? null).toBeNull()
    // Now an ordinary step, so it can be removed.
    await removeTinyStep(repo, steps[0].id)
    expect(await repo.listSteps()).toHaveLength(0)
  })

  it('a day\'s copy of a repeating step cannot be edited or removed directly', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)
    const [step] = await repo.listSteps()
    await expect(editTinyStep(repo, step.id, 'Other')).rejects.toBeInstanceOf(UserError)
    await expect(removeTinyStep(repo, step.id)).rejects.toBeInstanceOf(UserError)
  })

  it('a finished copy still counts for the streak and stays after the repeat stops', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)
    const [step] = await repo.listSteps()
    await completeTinyStep(repo, step.id, TODAY)

    const [template] = await repo.listRepeatingSteps()
    await repo.deleteRepeatingStep(template.id)
    const steps = await repo.listSteps()
    expect(steps).toHaveLength(1)
    expect(steps[0].completedAt).not.toBeNull()
  })

  it('earns Habit Builder once, on the first repeating step', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    expect(await addRepeatingStep(repo, goal.id, 'Drink water', TODAY)).toEqual(['habit_builder'])
    expect(await addRepeatingStep(repo, goal.id, 'Stretch', TODAY)).toEqual([])
    expect((await repo.listBadges()).map((b) => b.key)).toEqual(['habit_builder'])
  })

  it('refuses an empty repeating step without creating a template', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Health')
    await expect(addRepeatingStep(repo, goal.id, '  ', TODAY)).rejects.toBeInstanceOf(UserError)
    expect(await repo.listRepeatingSteps()).toHaveLength(0)
  })

  it('loads a saved state from before repeating steps existed', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Old goal')
    await repo.addStep(goal.id, 'Old step', TODAY)
    const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) ?? '{}')
    delete saved.repeating
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(saved))

    expect(await freshRepo().listRepeatingSteps()).toEqual([])
    await addRepeatingStep(freshRepo(), goal.id, 'New habit', TODAY)
    expect(await freshRepo().listRepeatingSteps()).toHaveLength(1)
  })

  it('only materializes a repeating step on its scheduled weekdays', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Work')
    // 2026-12-06 is Sunday (7); Weekdays are Mon..Fri (1..5).
    await addRepeatingStep(repo, goal.id, 'Plan standup', '2026-12-06', [1, 2, 3, 4, 5])
    expect(await repo.listSteps()).toHaveLength(0)

    // Still skipped on Saturday 2026-12-12, materialized on Monday 2026-12-07.
    await syncRepeatingSteps(repo, '2026-12-12')
    expect(await repo.listSteps()).toHaveLength(0)

    await syncRepeatingSteps(repo, '2026-12-07')
    const steps = await repo.listSteps()
    expect(steps).toHaveLength(1)
    expect(steps[0].scheduledFor).toBe('2026-12-07')
  })

  it('refuses a repeating step with no weekdays chosen', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Work')
    await expect(addRepeatingStep(repo, goal.id, 'Empty', TODAY, [])).rejects.toBeInstanceOf(UserError)
  })

  it('snoozes an unfinished step to tomorrow and refuses finished steps', async () => {
    const repo = freshRepo()
    const goal = await repo.createGoal('Home')
    const step = await addTinyStep(repo, goal.id, 'Tidy desk', '2026-12-07')

    await snoozeStepToTomorrow(repo, step.id, '2026-12-07')
    expect((await repo.listSteps())[0].scheduledFor).toBe('2026-12-08')

    // Calling again when already scheduled for tomorrow is a no-op.
    await snoozeStepToTomorrow(repo, step.id, '2026-12-07')
    expect((await repo.listSteps())[0].scheduledFor).toBe('2026-12-08')

    await repo.completeStep(step.id)
    await expect(snoozeStepToTomorrow(repo, step.id, '2026-12-07')).rejects.toBeInstanceOf(UserError)

    await addRepeatingStep(repo, goal.id, 'Daily stretch', '2026-12-07')
    const repeated = (await repo.listSteps()).find((s) => s.repeatingId)!
    await expect(snoozeStepToTomorrow(repo, repeated.id, '2026-12-07')).rejects.toBeInstanceOf(UserError)
  })
})

describe('feedback', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
  })

  it('stores trimmed feedback with the page it came from', async () => {
    const repo = freshRepo()
    await sendFeedback(repo, '  The streak button is hard to find  ', '/goals')
    const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) ?? '{}')
    expect(saved.feedback).toHaveLength(1)
    expect(saved.feedback[0]).toMatchObject({ body: 'The streak button is hard to find', page: '/goals' })
  })

  it('refuses blank and overlong feedback', async () => {
    const repo = freshRepo()
    await expect(sendFeedback(repo, '   ', null)).rejects.toBeInstanceOf(UserError)
    await expect(sendFeedback(repo, 'x'.repeat(1001), null)).rejects.toBeInstanceOf(UserError)
  })

  it('local mode has no owner and shares nothing', async () => {
    const repo = freshRepo()
    expect(await repo.isOwner()).toBe(false)
    expect(await repo.listFriendsActivity()).toEqual([])
    expect(await repo.listFeedback()).toEqual([])
  })

  it('will not start a challenge that is no longer offered', async () => {
    const base = freshRepo()
    const repo: Repo = { ...base, listChallenges: async () => [] }
    await expect(enrollInChallenge(repo, 'read-10', TODAY)).rejects.toBeInstanceOf(UserError)
    expect(await base.listEnrollments()).toHaveLength(0)
  })

  it('finishes a run on the length and reward it started with', async () => {
    const repo = freshRepo()
    const enrollment = await repo.enroll('read-10', TODAY, { durationDays: 2, xpReward: 30 })
    await checkInToChallenge(repo, enrollment.id, TODAY)
    await checkInToChallenge(repo, enrollment.id, nextDay(TODAY))
    const finished = (await repo.listEnrollments()).find((e) => e.id === enrollment.id)
    expect(finished?.status).toBe('completed')
    expect(await xp(repo)).toBeGreaterThanOrEqual(XP.CHECKIN * 2 + 30)
  })

  it('ends a run after its own length, even if the challenge is changed later', async () => {
    const repo = freshRepo()
    const enrollment = await repo.enroll('read-10', TODAY, { durationDays: 2, xpReward: 30 })
    // Three days later, the run's two-day window is over.
    await enrollInChallenge(repo, 'walk-20', nextDay(nextDay(TODAY)))
    const ended = (await repo.listEnrollments()).find((e) => e.id === enrollment.id)
    expect(ended?.status).toBe('ended')
  })
})

function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

describe('goal target days', () => {
  let repo: Repo
  let goalId: string

  beforeEach(async () => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    repo = freshRepo()
    goalId = (await repo.createGoal('Write')).id
  })

  const target = async () => (await repo.listGoals())[0].targetDay

  it('saves today and later days, and clears with null', async () => {
    await setGoalTargetDay(repo, goalId, TODAY, TODAY)
    expect(await target()).toBe(TODAY)
    await setGoalTargetDay(repo, goalId, '2027-06-01', TODAY)
    expect(await target()).toBe('2027-06-01')
    await setGoalTargetDay(repo, goalId, null, TODAY)
    expect(await target()).toBeNull()
  })

  it('refuses a past day and keeps the old one', async () => {
    await setGoalTargetDay(repo, goalId, '2026-12-20', TODAY)
    await expect(setGoalTargetDay(repo, goalId, '2026-12-05', TODAY)).rejects.toThrow('Pick today or a later day.')
    expect(await target()).toBe('2026-12-20')
  })

  it('refuses text that is not a real date', async () => {
    for (const bad of ['tomorrow', '2026-13-01', '2026-02-30', '12/31/2026', '']) {
      await expect(setGoalTargetDay(repo, goalId, bad, TODAY)).rejects.toThrow('Pick a real date.')
    }
    expect(await target()).toBeNull()
  })

  it('refuses a day more than three years away, but allows the last day', async () => {
    await setGoalTargetDay(repo, goalId, '2029-12-05', TODAY)
    expect(await target()).toBe('2029-12-05')
    await expect(setGoalTargetDay(repo, goalId, '2029-12-06', TODAY)).rejects.toThrow('within the next three years')
    await expect(setGoalTargetDay(repo, goalId, '2206-01-01', TODAY)).rejects.toBeInstanceOf(UserError)
  })
})

describe('finishing a goal', () => {
  let repo: Repo

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    repo = freshRepo()
  })

  it('archives the goal as done, earns the Finisher badge, and gives no XP', async () => {
    const goal = await repo.createGoal('Write')
    const before = await xp(repo)
    const track = vi.spyOn(repo, 'trackEvent')
    const badges = await finishGoal(repo, goal.id, TODAY)

    expect(track).toHaveBeenCalledWith('goal_completed')
    expect(badges).toEqual(['goal_done'])
    expect(await repo.listGoals()).toEqual([])
    expect((await repo.listArchivedGoals())[0].completedAt).toBeTruthy()
    expect(await xp(repo)).toBe(before)
    expect((await repo.listBadges()).map((b) => b.key)).toContain('goal_done')
  })

  it('earns the badge once, and a second finish after reopening gives nothing more', async () => {
    const goal = await repo.createGoal('Write')
    await finishGoal(repo, goal.id, TODAY)
    await repo.restoreGoal(goal.id)
    const again = await finishGoal(repo, goal.id, TODAY)
    expect(again).toEqual([])
    expect((await repo.listBadges()).filter((b) => b.key === 'goal_done')).toHaveLength(1)
    expect(await xp(repo)).toBe(0)
  })

  it('refuses a goal that is not active', async () => {
    await expect(finishGoal(repo, 'nope', TODAY)).rejects.toThrow('That goal is not active.')
    const goal = await repo.createGoal('Put away')
    await repo.archiveGoal(goal.id)
    await expect(finishGoal(repo, goal.id, TODAY)).rejects.toBeInstanceOf(UserError)
  })

  it('does not count a goal that was only archived', async () => {
    const goal = await repo.createGoal('Put away')
    await repo.archiveGoal(goal.id)
    const other = await repo.createGoal('Other')
    await repo.archiveGoal(other.id)
    expect(await syncBadges(repo, TODAY)).not.toContain('goal_done')
  })
})

describe('boost themes', () => {
  let repo: Repo

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    repo = freshRepo()
  })

  it('saves the themes on the profile, trimmed and without repeats', async () => {
    const saved = await saveBoostThemes(repo, [' focus ', 'rest', 'focus', ''])
    expect(saved).toEqual(['focus', 'rest'])
    expect((await repo.getProfile()).boostThemes).toEqual(['focus', 'rest'])
  })

  it('clears them with an empty list', async () => {
    await saveBoostThemes(repo, ['focus'])
    expect(await saveBoostThemes(repo, [])).toEqual([])
  })

  it('accepts three and refuses a fourth, leaving the saved themes alone', async () => {
    await saveBoostThemes(repo, ['a', 'b', 'c'])
    await expect(saveBoostThemes(repo, ['a', 'b', 'c', 'd'])).rejects.toThrow('Pick up to 3 themes.')
    await expect(saveBoostThemes(repo, ['a', 'b', 'c', 'd'])).rejects.toBeInstanceOf(UserError)
    expect((await repo.getProfile()).boostThemes).toEqual(['a', 'b', 'c'])
  })

  it('counts a repeated theme once toward the limit of three', async () => {
    expect(await saveBoostThemes(repo, ['a', 'a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
  })

  it('loads today\'s boost from the chosen theme, and from everything when none is chosen', async () => {
    const make = (id: string, tag: string) => ({ id, text: id, author: 'Me', tags: [tag] })
    const focus = Array.from({ length: 6 }, (_, i) => make(`f${i}`, 'focus'))
    const rest = Array.from({ length: 6 }, (_, i) => make(`r${i}`, 'rest'))
    const stubbed = Object.assign(Object.create(repo) as Repo, { listBoosts: async () => [...focus, ...rest] })

    for (let i = 0; i < 12; i++) {
      const day = `2026-12-${String(i + 1).padStart(2, '0')}`
      expect((await loadTodayBoost(stubbed, USER, day, ['focus']))?.tags).toEqual(['focus'])
    }
    const everything = new Set<string>()
    for (let i = 0; i < 12; i++) {
      everything.add((await loadTodayBoost(stubbed, USER, `2026-12-${String(i + 1).padStart(2, '0')}`))!.id)
    }
    expect(everything.size).toBe(12)
  })
})

describe('reacting to a wall note', () => {
  let repo: Repo

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    repo = freshRepo()
  })

  it('turns a reaction on, records the event, and turns it off without a second event', async () => {
    const [note] = await repo.listCheerNotes()
    const track = vi.spyOn(repo, 'trackEvent')

    expect(await reactToCheerNote(repo, note.id, 'heart')).toBe(true)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('note_reacted')

    expect(await reactToCheerNote(repo, note.id, 'heart')).toBe(false)
    expect(track).toHaveBeenCalledTimes(1)
  })

  it('refuses a kind that does not exist before asking the repo', async () => {
    const [note] = await repo.listCheerNotes()
    const toggle = vi.spyOn(repo, 'toggleReaction')
    await expect(reactToCheerNote(repo, note.id, 'angry' as never)).rejects.toThrow('That reaction is not available.')
    expect(toggle).not.toHaveBeenCalled()
  })

  it('passes on a refusal for a note that is gone', async () => {
    await expect(reactToCheerNote(repo, 'missing', 'thanks')).rejects.toBeInstanceOf(UserError)
  })
})
