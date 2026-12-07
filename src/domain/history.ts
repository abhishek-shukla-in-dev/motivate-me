import type { Checkin, Goal, TinyStep } from '../data/types'
import { addDays, type DayKey } from '../lib/time'
import { streakStatus } from './streaks'

/** The grid shows this many weeks, ending with the week that contains today. */
export const HISTORY_WEEKS = 12

/** How busy a day was, from 0 (nothing) to 4 (a lot). Drives the colour of a cell. */
export type ActivityLevel = 0 | 1 | 2 | 3 | 4

export interface HistoryDay {
  day: DayKey
  /** Tiny steps finished on this day (by the day they were planned for). */
  steps: number
  /** Challenge check-ins made for this day. */
  checkins: number
  level: ActivityLevel
  /** After today. Shown as an empty slot, never as a missed day. */
  future: boolean
  /** The text of the steps finished that day, for the person's eyes only. */
  stepTexts: string[]
}

export interface GoalProgress {
  goalId: string
  title: string
  status: 'active' | 'archived' | 'done'
  /** Finished steps, all time. */
  stepsDone: number
}

export interface History {
  /** Oldest week first. Each week runs Monday to Sunday. */
  weeks: HistoryDay[][]
  stepsFinished: number
  /** Days with at least one finished step or challenge check-in. */
  activeDays: number
  /** Most days in a row with a finished step. Freezes are not counted. */
  longestStreak: number
  /** The streak shown on Today, so both screens agree. */
  currentStreak: number
  goals: GoalProgress[]
}

export interface HistoryInput {
  /** Today in the person's timezone. */
  today: DayKey
  steps: TinyStep[]
  checkins: Checkin[]
  goals: Goal[]
  archivedGoals: Goal[]
}

export function levelFor(count: number): ActivityLevel {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count === 2) return 2
  if (count <= 4) return 3
  return 4
}

/** The Monday on or before this day. */
function mondayOf(day: DayKey): DayKey {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  return addDays(day, -((weekday + 6) % 7))
}

/** Longest run of consecutive calendar days in a set of days. */
export function longestRun(days: Iterable<DayKey>): number {
  const sorted = [...new Set(days)].sort()
  let best = 0
  let run = 0
  let previous: DayKey | null = null
  for (const day of sorted) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  return best
}

/** Builds the history view from data the app already stores. Pure, so it is easy to test. */
export function buildHistory(input: HistoryInput): History {
  const doneSteps = input.steps.filter((s) => s.completedAt !== null && s.scheduledFor <= input.today)

  const stepsByDay = new Map<DayKey, TinyStep[]>()
  for (const step of doneSteps) {
    stepsByDay.set(step.scheduledFor, [...(stepsByDay.get(step.scheduledFor) ?? []), step])
  }
  const checkinsByDay = new Map<DayKey, number>()
  for (const checkin of input.checkins) {
    checkinsByDay.set(checkin.dayKey, (checkinsByDay.get(checkin.dayKey) ?? 0) + 1)
  }

  const firstDay = addDays(mondayOf(input.today), -7 * (HISTORY_WEEKS - 1))
  const weeks: HistoryDay[][] = []
  for (let week = 0; week < HISTORY_WEEKS; week++) {
    const days: HistoryDay[] = []
    for (let offset = 0; offset < 7; offset++) {
      const day = addDays(firstDay, week * 7 + offset)
      const future = day > input.today
      const steps = future ? [] : (stepsByDay.get(day) ?? [])
      const checkins = future ? 0 : (checkinsByDay.get(day) ?? 0)
      days.push({
        day,
        steps: steps.length,
        checkins,
        level: levelFor(steps.length + checkins),
        future,
        stepTexts: steps.map((s) => s.text),
      })
    }
    weeks.push(days)
  }

  const stepDays = [...stepsByDay.keys()]
  const activeDays = new Set<DayKey>([...stepDays, ...checkinsByDay.keys()])

  const titles = new Map<string, { title: string; status: GoalProgress['status'] }>()
  for (const goal of input.goals) titles.set(goal.id, { title: goal.title, status: 'active' })
  for (const goal of input.archivedGoals) titles.set(goal.id, { title: goal.title, status: goal.completedAt ? 'done' : 'archived' })
  const perGoal = new Map<string, number>()
  for (const step of doneSteps) perGoal.set(step.goalId, (perGoal.get(step.goalId) ?? 0) + 1)
  const goals = [...titles]
    .map(([goalId, info]) => ({ goalId, ...info, stepsDone: perGoal.get(goalId) ?? 0 }))
    .sort((a, b) => b.stepsDone - a.stepsDone || a.title.localeCompare(b.title))

  return {
    weeks,
    stepsFinished: doneSteps.length,
    activeDays: activeDays.size,
    longestStreak: longestRun(stepDays),
    currentStreak: streakStatus(stepDays, input.today).streak,
    goals,
  }
}
