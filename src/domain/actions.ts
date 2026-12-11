import type { Repo } from '../data/repo'
import { REACTION_KINDS, type BadgeKey, type Enrollment, type ReactionKind, type TinyStep } from '../data/types'
import { addDays, daysBetween, type DayKey, type Weekday } from '../lib/time'
import { isRealDay, MAX_TARGET_DAYS_AHEAD } from './goalTarget'
import { MAX_BOOST_THEMES, MAX_NEW_BOOSTS_PER_DAY, pickDailyBoost } from './boost'
import { checkNote, MAX_NOTES_PER_DAY } from './moderation'
import { earnedBadgeKeys, type BadgeStats, XP } from './progress'
import { ALL_WEEKDAYS, isScheduledOn, normalizeDaysOfWeek } from './repeatSchedule'
import { currentStreak } from './streaks'

/** An error whose message is safe to show directly to the user. */
export class UserError extends Error {}

const MAX_STEP_LENGTH = 120

/** Challenge day 1 is the day the user enrolled. */
export function challengeDayNumber(startDay: DayKey, today: DayKey): number {
  return daysBetween(startDay, today) + 1
}

/**
 * Ends active enrollments whose window has passed without completion. Uses the
 * length copied into each run, so editing or retiring a challenge doesn't change it.
 */
export async function syncChallenges(repo: Repo, today: DayKey): Promise<void> {
  const enrollments = await repo.listEnrollments()
  for (const enrollment of enrollments) {
    if (enrollment.status !== 'active') continue
    if (challengeDayNumber(enrollment.startDay, today) > enrollment.durationDays) {
      await repo.setEnrollmentStatus(enrollment.id, 'ended')
    }
  }
}

/** Most challenges a person can be in at once. The database enforces the same limit. */
export const MAX_ACTIVE_CHALLENGES = 3
export const MAX_CHECKIN_NOTE_LENGTH = 200

function cleanCheckinNote(note: string | undefined): string | undefined {
  const clean = (note ?? '').trim()
  if (clean.length === 0) return undefined
  if (clean.length > MAX_CHECKIN_NOTE_LENGTH) {
    throw new UserError(`Keep check-in notes to ${MAX_CHECKIN_NOTE_LENGTH} characters or fewer.`)
  }
  return clean
}

const MAX_GOAL_LENGTH = 120
const MAX_FEEDBACK_LENGTH = 1000

function cleanStepText(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (clean.length === 0) throw new UserError('Write what the tiny step is first.')
  if (clean.length > MAX_STEP_LENGTH) {
    throw new UserError(`Keep steps under ${MAX_STEP_LENGTH} characters.`)
  }
  return clean
}

export async function addTinyStep(repo: Repo, goalId: string, text: string, today: DayKey) {
  return repo.addStep(goalId, cleanStepText(text), today)
}

/** Adds a step that reappears on the chosen weekdays until the user stops it. */
export async function addRepeatingStep(
  repo: Repo,
  goalId: string,
  text: string,
  today: DayKey,
  daysOfWeek: readonly Weekday[] = ALL_WEEKDAYS,
) {
  const days = normalizeDaysOfWeek(daysOfWeek)
  if (days.length === 0) throw new UserError('Pick at least one day to repeat.')
  const template = await repo.createRepeatingStep(goalId, cleanStepText(text), days)
  if (isScheduledOn(days, today)) {
    await repo.addRepeatedStep(template, today)
  }
  return syncBadges(repo, today)
}

/**
 * Makes sure every repeating step scheduled for today has its copy. Safe to call as often
 * as you like. Days the app was not opened are not backfilled, so a missed day
 * never leaves a pile of overdue steps. Repeats on archived goals pause until
 * the goal is restored.
 */
export async function syncRepeatingSteps(repo: Repo, today: DayKey): Promise<void> {
  const templates = await repo.listRepeatingSteps()
  if (templates.length === 0) return
  const [goals, steps] = await Promise.all([repo.listGoals(), repo.listSteps()])
  const activeGoalIds = new Set(goals.map((g) => g.id))
  const haveToday = new Set(
    steps.filter((s) => s.scheduledFor === today && s.repeatingId).map((s) => s.repeatingId),
  )
  for (const template of templates) {
    if (!activeGoalIds.has(template.goalId) || haveToday.has(template.id)) continue
    if (!isScheduledOn(template.daysOfWeek, today)) continue
    await repo.addRepeatedStep(template, today)
  }
}

async function findUnfinishedStep(repo: Repo, stepId: string, action: string) {
  const step = (await repo.listSteps()).find((s) => s.id === stepId)
  if (!step) throw new UserError('That step no longer exists.')
  if (step.completedAt) {
    throw new UserError(`Finished steps are part of your history, so they can't be ${action}.`)
  }
  return step
}

export async function editTinyStep(repo: Repo, stepId: string, text: string): Promise<void> {
  const clean = cleanStepText(text)
  const step = await findUnfinishedStep(repo, stepId, 'changed')
  if (step.repeatingId) {
    throw new UserError('This step repeats every day. Stop repeating it from Goals to change it.')
  }
  await repo.updateStepText(stepId, clean)
}

export async function removeTinyStep(repo: Repo, stepId: string): Promise<void> {
  const step = await findUnfinishedStep(repo, stepId, 'removed')
  if (step.repeatingId) {
    throw new UserError('This step repeats every day. Stop repeating it from Goals to remove it.')
  }
  await repo.deleteStep(stepId)
}

/**
 * Puts back a step that was just removed, on the same goal and day. It gets a new id,
 * because the repo has no undelete.
 */
export async function restoreRemovedStep(repo: Repo, step: TinyStep): Promise<void> {
  const clean = step.text.trim()
  if (!clean) throw new UserError('That step has no text to restore.')
  await repo.addStep(step.goalId, clean, step.scheduledFor)
}

export async function moveStepToToday(repo: Repo, stepId: string, today: DayKey): Promise<void> {
  const step = await findUnfinishedStep(repo, stepId, 'moved')
  if (step.scheduledFor === today) return
  await repo.moveStep(stepId, today)
}

/** Snoozes an unfinished step to tomorrow. */
export async function snoozeStepToTomorrow(repo: Repo, stepId: string, today: DayKey): Promise<void> {
  const step = await findUnfinishedStep(repo, stepId, 'moved')
  if (step.repeatingId) {
    throw new UserError('This step repeats on a schedule. Stop repeating it from Goals to move it.')
  }
  const tomorrow = addDays(today, 1)
  if (step.scheduledFor === tomorrow) return
  await repo.moveStep(stepId, tomorrow)
}

/** Moves several unfinished steps to today. Steps that were finished or removed meanwhile are skipped. */
export async function moveStepsToToday(repo: Repo, stepIds: string[], today: DayKey): Promise<void> {
  for (const id of stepIds) {
    try {
      await moveStepToToday(repo, id, today)
    } catch (error) {
      if (!(error instanceof UserError)) throw error
    }
  }
}

/** Sends feedback to the app owner. `page` is where the user was when they wrote it. */
export async function sendFeedback(repo: Repo, raw: string, page: string | null): Promise<void> {
  const clean = raw.trim()
  if (clean.length === 0) throw new UserError('Write a few words first.')
  if (clean.length > MAX_FEEDBACK_LENGTH) {
    throw new UserError(`Keep feedback under ${MAX_FEEDBACK_LENGTH} characters.`)
  }
  await repo.sendFeedback(clean, page ? page.slice(0, 60) : null)
}

export async function renameGoalTitle(repo: Repo, goalId: string, title: string): Promise<void> {
  const clean = title.trim().replace(/\s+/g, ' ')
  if (clean.length === 0) throw new UserError('Give the goal a name first.')
  if (clean.length > MAX_GOAL_LENGTH) {
    throw new UserError(`Keep goal names under ${MAX_GOAL_LENGTH} characters.`)
  }
  await repo.renameGoal(goalId, clean)
}

/** Sets the day a goal should be reached by, or clears it with null. Past days are refused. */
export async function setGoalTargetDay(repo: Repo, goalId: string, day: DayKey | null, today: DayKey): Promise<void> {
  if (day !== null) {
    if (!isRealDay(day)) throw new UserError('Pick a real date.')
    if (day < today) throw new UserError('Pick today or a later day.')
    if (daysBetween(today, day) > MAX_TARGET_DAYS_AHEAD) {
      throw new UserError('Pick a day within the next three years.')
    }
  }
  await repo.setGoalTarget(goalId, day)
}

/**
 * Marks an active goal done and returns any badges that earned. It earns no XP: restoring
 * and finishing a goal again would otherwise be a way to farm it. The one-time badge cannot be.
 */
export async function finishGoal(repo: Repo, goalId: string, today: DayKey): Promise<BadgeKey[]> {
  const goal = (await repo.listGoals()).find((g) => g.id === goalId)
  if (!goal) throw new UserError('That goal is not active.')
  await repo.completeGoal(goalId)
  await repo.trackEvent('goal_completed')
  return syncBadges(repo, today)
}

export async function completeTinyStep(repo: Repo, stepId: string, today: DayKey) {
  const step = (await repo.listSteps()).find((s) => s.id === stepId)
  if (!step) throw new UserError('That step no longer exists.')
  if (step.completedAt) return []
  if (step.scheduledFor !== today) {
    throw new UserError('Tiny steps can be completed on the day they are scheduled.')
  }
  await repo.completeStep(stepId)
  await repo.addXp(XP.TINY_STEP)
  await repo.trackEvent('tiny_step_completed')
  // Finishing any step ends the guided first run.
  if (!(await repo.getProfile()).onboardedAt) {
    await repo.completeOnboarding()
  }
  return syncBadges(repo, today)
}

/**
 * Guided first run: creates a goal and one two-minute step for today. Returns
 * the step so the UI can point the user at it.
 */
export async function startFirstWin(
  repo: Repo,
  starter: { title: string; firstStep: string },
  today: DayKey,
) {
  const goal = await repo.createGoal(starter.title.slice(0, 120))
  return addTinyStep(repo, goal.id, starter.firstStep, today)
}

/** Ends the guided first run without a step. The user can still start anytime. */
export async function skipOnboarding(repo: Repo): Promise<void> {
  await repo.completeOnboarding()
}

export async function enrollInChallenge(repo: Repo, challengeId: string, today: DayKey) {
  // Only challenges that are still offered can be started.
  const challenge = (await repo.listChallenges()).find((c) => c.id === challengeId)
  if (!challenge) throw new UserError('That challenge is not available.')
  await syncChallenges(repo, today)
  const active = (await repo.listEnrollments()).filter((e) => e.status === 'active')
  if (active.some((e) => e.challengeId === challengeId)) {
    throw new UserError('You are already in this challenge.')
  }
  if (active.length >= MAX_ACTIVE_CHALLENGES) {
    throw new UserError(
      `You can be in ${MAX_ACTIVE_CHALLENGES} challenges at a time. Finish one before joining another.`,
    )
  }
  const enrollment = await repo.enroll(challengeId, today, {
    durationDays: challenge.durationDays,
    xpReward: challenge.xpReward,
  })
  await repo.trackEvent('challenge_enrolled', { challengeId })
  return enrollment
}

export async function checkInToChallenge(
  repo: Repo,
  enrollmentId: string,
  today: DayKey,
  note?: string,
) {
  const cleanNote = cleanCheckinNote(note)
  await syncChallenges(repo, today)
  const enrollment: Enrollment | undefined = (await repo.listEnrollments()).find(
    (e) => e.id === enrollmentId,
  )
  if (!enrollment || enrollment.status !== 'active') {
    throw new UserError('This challenge is no longer active.')
  }
  const dayNumber = challengeDayNumber(enrollment.startDay, today)
  if (dayNumber < 1 || dayNumber > enrollment.durationDays) {
    throw new UserError('Today is outside this challenge window.')
  }

  const mine = (await repo.listCheckins()).filter((c) => c.enrollmentId === enrollmentId)
  if (mine.some((c) => c.dayNumber === dayNumber)) return []

  await repo.checkIn(enrollmentId, dayNumber, today, cleanNote)
  await repo.addXp(XP.CHECKIN)
  await repo.trackEvent('challenge_checkin', { challengeId: enrollment.challengeId, dayNumber })

  if (mine.length + 1 >= enrollment.durationDays) {
    await repo.setEnrollmentStatus(enrollmentId, 'completed')
    await repo.addXp(enrollment.xpReward)
    await repo.trackEvent('challenge_completed', { challengeId: enrollment.challengeId })
  }
  return syncBadges(repo, today)
}

export async function toggleFavoriteBoost(repo: Repo, boostId: string, today: DayKey) {
  const favorited = await repo.toggleFavorite(boostId)
  await syncBadges(repo, today)
  return favorited
}

export async function requestNewBoost(repo: Repo, day: DayKey): Promise<void> {
  const offset = await repo.getBoostOffset(day)
  if (offset >= MAX_NEW_BOOSTS_PER_DAY) {
    throw new UserError(`You can pull up to ${MAX_NEW_BOOSTS_PER_DAY} extra boosts a day. Come back tomorrow.`)
  }
  await repo.bumpBoostOffset(day)
}

export async function loadTodayBoost(repo: Repo, userId: string, day: DayKey, themes: string[] = []) {
  const [boosts, offset] = await Promise.all([repo.listBoosts(), repo.getBoostOffset(day)])
  return pickDailyBoost(boosts, userId, day, offset, themes)
}

/** Saves the themes a person wants their boosts to lean toward. Up to three; none clears them. */
export async function saveBoostThemes(repo: Repo, themes: string[]): Promise<string[]> {
  const clean = [...new Set(themes.map((t) => t.trim()).filter((t) => t.length > 0))]
  if (clean.length > MAX_BOOST_THEMES) {
    throw new UserError(`Pick up to ${MAX_BOOST_THEMES} themes.`)
  }
  const profile = await repo.updateProfile({ boostThemes: clean })
  return profile.boostThemes
}

export async function postCheerNote(repo: Repo, raw: string, today: DayKey) {
  const check = checkNote(raw)
  if (!check.ok) throw new UserError(check.reason)
  const postedToday = await repo.countMyNotes(today)
  if (postedToday >= MAX_NOTES_PER_DAY) {
    throw new UserError(`You can post ${MAX_NOTES_PER_DAY} notes a day. Thanks for spreading kindness.`)
  }
  const note = await repo.postNote(check.body, today)
  await repo.trackEvent('note_posted')
  await syncBadges(repo, today)
  return note
}

/** Reacts to a wall note, or takes the reaction back. Resolves true when it is now on. */
export async function reactToCheerNote(repo: Repo, id: string, kind: ReactionKind): Promise<boolean> {
  if (!REACTION_KINDS.includes(kind)) throw new UserError('That reaction is not available.')
  const on = await repo.toggleReaction(id, kind)
  if (on) await repo.trackEvent('note_reacted')
  return on
}

export async function reportCheerNote(repo: Repo, id: string): Promise<void> {
  await repo.reportNote(id)
  await repo.trackEvent('note_reported')
}

export async function computeBadgeStats(repo: Repo, today: DayKey): Promise<BadgeStats> {
  const [steps, enrollments, notesPosted, favoriteIds, archivedGoals, repeating, buddy] = await Promise.all([
    repo.listSteps(),
    repo.listEnrollments(),
    repo.countMyNotes(),
    repo.listFavoriteIds(),
    repo.listArchivedGoals(),
    repo.listRepeatingSteps(),
    repo.getMyBuddy(today),
  ])
  const completed = steps.filter((s) => s.completedAt !== null)
  const completedDays = [...new Set(completed.map((s) => s.scheduledFor))]
  return {
    completedSteps: completed.length,
    currentStreak: currentStreak(completedDays, today),
    completedChallenges: enrollments.filter((e) => e.status === 'completed').length,
    notesPosted,
    favorites: favoriteIds.length,
    goalsCompleted: archivedGoals.filter((g) => g.completedAt !== null).length,
    repeatingSteps: repeating.length,
    hasBuddy: buddy !== null,
  }
}

/** Awards any badges newly earned and returns their keys so the UI can celebrate. */
export async function syncBadges(repo: Repo, today: DayKey): Promise<BadgeKey[]> {
  const stats = await computeBadgeStats(repo, today)
  const owned = new Set((await repo.listBadges()).map((b) => b.key))
  const fresh = earnedBadgeKeys(stats).filter((key) => !owned.has(key))
  for (const key of fresh) {
    await repo.awardBadge(key)
  }
  return fresh
}
