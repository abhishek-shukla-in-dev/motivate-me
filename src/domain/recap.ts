import type { Badge, BadgeKey, Challenge, Checkin, Enrollment, TinyStep } from '../data/types'
import { addDays, dayKeyFor, type DayKey } from '../lib/time'
import { XP } from './progress'
import { currentStreak } from './streaks'

/** The recap covers the last seven calendar days, including today. */
export const RECAP_DAYS = 7

export interface RecapInput {
  /** Today in the user's timezone. The recap window ends here. */
  today: DayKey
  timezone: string
  steps: TinyStep[]
  checkins: Checkin[]
  badges: Badge[]
  enrollments: Enrollment[]
  challenges: Challenge[]
}

export interface ChallengeHighlight {
  title: string
  checkins: number
}

export interface PeriodTotals {
  stepsDone: number
  activeDays: number
}

export interface WeeklyRecap {
  startDay: DayKey
  endDay: DayKey
  stepsDone: number
  /** Days with at least one completed tiny step or challenge check-in. */
  activeDays: number
  challengeCheckins: number
  /** XP from steps and check-ins in this window. Challenge completion bonuses are not included. */
  xpEarned: number
  /** Current streak, measured from the end of the window. */
  streak: number
  badges: BadgeKey[]
  challenges: ChallengeHighlight[]
  /** The seven days before this window, for comparison. */
  previous: PeriodTotals
}

function inRange(day: DayKey, start: DayKey, end: DayKey): boolean {
  return day >= start && day <= end
}

/** Counts completed steps and distinct active days inside [start, end]. */
function totalsFor(
  start: DayKey,
  end: DayKey,
  completedSteps: TinyStep[],
  checkins: Checkin[],
): PeriodTotals {
  const stepDays = completedSteps.filter((s) => inRange(s.scheduledFor, start, end))
  const checkinDays = checkins.filter((c) => inRange(c.dayKey, start, end))
  const activeDays = new Set<DayKey>([
    ...stepDays.map((s) => s.scheduledFor),
    ...checkinDays.map((c) => c.dayKey),
  ])
  return { stepsDone: stepDays.length, activeDays: activeDays.size }
}

/** Builds the recap from data the app already stores. Pure, so it is easy to test. */
export function buildWeeklyRecap(input: RecapInput): WeeklyRecap {
  const endDay = input.today
  const startDay = addDays(endDay, -(RECAP_DAYS - 1))
  const previousEnd = addDays(startDay, -1)
  const previousStart = addDays(previousEnd, -(RECAP_DAYS - 1))

  const completedSteps = input.steps.filter((s) => s.completedAt !== null)
  const checkinsInWindow = input.checkins.filter((c) => inRange(c.dayKey, startDay, endDay))
  const current = totalsFor(startDay, endDay, completedSteps, input.checkins)
  const previous = totalsFor(previousStart, previousEnd, completedSteps, input.checkins)

  const enrollmentById = new Map(input.enrollments.map((e) => [e.id, e]))
  const challengeById = new Map(input.challenges.map((c) => [c.id, c]))
  const perChallenge = new Map<string, number>()
  for (const checkin of checkinsInWindow) {
    const enrollment = enrollmentById.get(checkin.enrollmentId)
    const title = enrollment ? challengeById.get(enrollment.challengeId)?.title : undefined
    if (!title) continue
    perChallenge.set(title, (perChallenge.get(title) ?? 0) + 1)
  }
  const challenges = [...perChallenge]
    .map(([title, checkins]) => ({ title, checkins }))
    .sort((a, b) => b.checkins - a.checkins || a.title.localeCompare(b.title))

  const badges = input.badges
    .filter((b) => inRange(dayKeyFor(new Date(b.earnedAt), input.timezone), startDay, endDay))
    .map((b) => b.key)

  return {
    startDay,
    endDay,
    stepsDone: current.stepsDone,
    activeDays: current.activeDays,
    challengeCheckins: checkinsInWindow.length,
    xpEarned: current.stepsDone * XP.TINY_STEP + checkinsInWindow.length * XP.CHECKIN,
    streak: currentStreak(
      completedSteps.map((s) => s.scheduledFor),
      endDay,
    ),
    badges,
    challenges,
    previous,
  }
}

/** A short, warm line for the top of the recap. Never shames a quiet week. */
export function recapHeadline(recap: WeeklyRecap): string {
  if (recap.activeDays === 0) {
    return 'Every week starts with one small step. Yours can start today.'
  }
  if (recap.activeDays >= RECAP_DAYS) {
    return 'Every single day this week. That is real momentum.'
  }
  if (recap.activeDays >= 4) {
    return `${recap.activeDays} active days. Consistency is taking shape.`
  }
  return `${recap.activeDays} active ${recap.activeDays === 1 ? 'day' : 'days'}. Each one counts.`
}
