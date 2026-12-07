import { describe, expect, it } from 'vitest'
import type { Checkin, Goal, TinyStep } from '../data/types'
import { buildHistory, HISTORY_WEEKS, levelFor, longestRun, type HistoryInput } from './history'

// 2026-12-07 is a Monday, so the grid starts 11 weeks earlier on Monday 2026-09-21.
const TODAY = '2026-12-07'

const step = (id: string, day: string, goalId = 'g1', done = true): TinyStep => ({
  id,
  goalId,
  text: `Step ${id}`,
  scheduledFor: day,
  completedAt: done ? `${day}T10:00:00Z` : null,
})
const checkin = (day: string, n = 1): Checkin => ({ enrollmentId: 'e1', dayNumber: n, dayKey: day })
const goal = (id: string, title: string): Goal => ({ id, title, archived: false, createdAt: '2026-01-01T00:00:00Z', targetDay: null, completedAt: null })

function build(overrides: Partial<HistoryInput> = {}) {
  return buildHistory({ today: TODAY, steps: [], checkins: [], goals: [], archivedGoals: [], ...overrides })
}

const allDays = (history: ReturnType<typeof build>) => history.weeks.flat()
const cell = (history: ReturnType<typeof build>, day: string) => allDays(history).find((c) => c.day === day)

describe('levelFor', () => {
  it('maps counts to four levels above empty', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(levelFor)).toEqual([0, 1, 2, 3, 3, 4, 4])
    expect(levelFor(-1)).toBe(0)
  })
})

describe('longestRun', () => {
  it('is 0 for no days and 1 for a single day', () => {
    expect(longestRun([])).toBe(0)
    expect(longestRun(['2026-12-01'])).toBe(1)
  })

  it('finds the longest of several runs, ignoring order and duplicates', () => {
    const days = ['2026-12-05', '2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-10', '2026-12-11']
    expect(longestRun(days)).toBe(5)
  })

  it('keeps the earlier run when a later one ties', () => {
    expect(longestRun(['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06'])).toBe(2)
  })

  it('crosses month and year ends', () => {
    expect(longestRun(['2026-12-30', '2026-12-31', '2027-01-01'])).toBe(3)
  })
})

describe('buildHistory: the grid', () => {
  it('is twelve Monday-to-Sunday weeks ending with the week that has today', () => {
    const history = build()
    expect(history.weeks).toHaveLength(HISTORY_WEEKS)
    expect(history.weeks.every((week) => week.length === 7)).toBe(true)
    expect(history.weeks[0][0].day).toBe('2026-09-21')
    expect(history.weeks[11][0].day).toBe('2026-12-07')
    expect(history.weeks[11][6].day).toBe('2026-12-13')
    expect(new Set(allDays(history).map((c) => c.day)).size).toBe(84)
  })

  it('starts on the right Monday when today is mid-week or a Sunday', () => {
    const wednesday = buildHistory({ today: '2026-12-09', steps: [], checkins: [], goals: [], archivedGoals: [] })
    expect(wednesday.weeks[11][0].day).toBe('2026-12-07')
    expect(wednesday.weeks[11].map((c) => c.future)).toEqual([false, false, false, true, true, true, true])

    const sunday = buildHistory({ today: '2026-12-13', steps: [], checkins: [], goals: [], archivedGoals: [] })
    expect(sunday.weeks[11][0].day).toBe('2026-12-07')
    expect(sunday.weeks[11].every((c) => !c.future)).toBe(true)
  })

  it('marks only days after today as future', () => {
    const history = build()
    expect(cell(history, TODAY)?.future).toBe(false)
    expect(cell(history, '2026-12-08')?.future).toBe(true)
  })

  it('counts finished steps and check-ins on their day, with levels and step text', () => {
    const history = build({
      steps: [step('a', '2026-12-05'), step('b', '2026-12-05'), step('c', '2026-12-05'), step('open', '2026-12-05', 'g1', false)],
      checkins: [checkin('2026-12-05'), checkin('2026-12-06', 2)],
    })
    expect(cell(history, '2026-12-05')).toMatchObject({ steps: 3, checkins: 1, level: 3, stepTexts: ['Step a', 'Step b', 'Step c'] })
    expect(cell(history, '2026-12-06')).toMatchObject({ steps: 0, checkins: 1, level: 1, stepTexts: [] })
    expect(cell(history, '2026-12-04')).toMatchObject({ steps: 0, checkins: 0, level: 0 })
  })

  it('leaves activity older than the grid out of the cells but in the totals', () => {
    const history = build({ steps: [step('old', '2026-01-01'), step('new', TODAY)] })
    expect(allDays(history).some((c) => c.day === '2026-01-01')).toBe(false)
    expect(history.stepsFinished).toBe(2)
    expect(history.activeDays).toBe(2)
  })

  it('ignores anything planned after today', () => {
    const history = build({ steps: [step('later', '2026-12-09')], checkins: [checkin('2026-12-09')] })
    expect(cell(history, '2026-12-09')).toMatchObject({ steps: 0, checkins: 0, level: 0, future: true })
    expect(history.stepsFinished).toBe(0)
    expect(history.longestStreak).toBe(0)
  })
})

describe('buildHistory: totals', () => {
  it('is all zero for a new person', () => {
    const history = build()
    expect(history).toMatchObject({ stepsFinished: 0, activeDays: 0, longestStreak: 0, currentStreak: 0, goals: [] })
  })

  it('counts a day once when it has both a step and a check-in', () => {
    const history = build({ steps: [step('a', '2026-12-05')], checkins: [checkin('2026-12-05'), checkin('2026-12-06', 2)] })
    expect(history.activeDays).toBe(2)
    expect(history.stepsFinished).toBe(1)
  })

  it('finds the longest streak separately from the current one', () => {
    const history = build({
      steps: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-12-06', '2026-12-07'].map((d, i) => step(`s${i}`, d)),
    })
    expect(history.longestStreak).toBe(4)
    expect(history.currentStreak).toBe(2)
  })

  it('does not count a freeze as a day in the longest streak', () => {
    const history = build({ steps: ['2026-12-03', '2026-12-05', '2026-12-06', '2026-12-07'].map((d, i) => step(`s${i}`, d)) })
    expect(history.longestStreak).toBe(3)
    expect(history.currentStreak).toBe(4)
  })

  it('does not count check-ins toward the streaks', () => {
    const history = build({ checkins: [checkin('2026-12-06'), checkin('2026-12-07', 2)] })
    expect(history.longestStreak).toBe(0)
    expect(history.currentStreak).toBe(0)
    expect(history.activeDays).toBe(2)
  })
})

describe('buildHistory: steps by goal', () => {
  it('lists goals by finished steps, most first, then by title, with archived ones marked', () => {
    const history = build({
      goals: [goal('g1', 'Read'), goal('g2', 'Walk'), goal('g3', 'Alpha')],
      archivedGoals: [goal('g4', 'Old project'), { ...goal('g5', 'Shipped'), archived: true, completedAt: '2026-12-01T10:00:00Z' }],
      steps: [
        step('a', '2026-12-01', 'g1'),
        step('b', '2026-12-02', 'g1'),
        step('c', '2026-12-03', 'g4'),
        step('d', '2026-12-04', 'g4'),
        step('e', '2026-12-05', 'g2'),
        step('open', '2026-12-05', 'g2', false),
      ],
    })
    expect(history.goals).toEqual([
      { goalId: 'g4', title: 'Old project', status: 'archived', stepsDone: 2 },
      { goalId: 'g1', title: 'Read', status: 'active', stepsDone: 2 },
      { goalId: 'g2', title: 'Walk', status: 'active', stepsDone: 1 },
      { goalId: 'g3', title: 'Alpha', status: 'active', stepsDone: 0 },
      { goalId: 'g5', title: 'Shipped', status: 'done', stepsDone: 0 },
    ])
  })

  it('leaves out steps whose goal is unknown', () => {
    const history = build({ steps: [step('a', '2026-12-01', 'gone')] })
    expect(history.goals).toEqual([])
    expect(history.stepsFinished).toBe(1)
  })
})
