import { describe, expect, it } from 'vitest'
import type { Badge, Challenge, Checkin, Enrollment, TinyStep } from '../data/types'
import { buildWeeklyRecap, recapHeadline, type RecapInput, type WeeklyRecap } from './recap'

const today = '2026-12-06'

function step(scheduledFor: string, completed = true): TinyStep {
  return {
    id: `s-${scheduledFor}-${Math.random()}`,
    goalId: 'g1',
    text: 'Step',
    scheduledFor,
    completedAt: completed ? `${scheduledFor}T09:00:00Z` : null,
  }
}

const challenge: Challenge = {
  id: 'read-10',
  title: 'Read 10 pages a day',
  description: '',
  durationDays: 7,
  xpReward: 100,
}

const enrollment: Enrollment = {
  id: 'e1',
  challengeId: 'read-10',
  startDay: '2026-12-01',
  status: 'active',
  durationDays: 7,
  xpReward: 100,
}

function input(overrides: Partial<RecapInput> = {}): RecapInput {
  return {
    today,
    timezone: 'UTC',
    steps: [],
    checkins: [],
    badges: [],
    enrollments: [enrollment],
    challenges: [challenge],
    ...overrides,
  }
}

describe('buildWeeklyRecap', () => {
  it('covers the last seven days including today', () => {
    const recap = buildWeeklyRecap(input())
    expect(recap.startDay).toBe('2026-11-30')
    expect(recap.endDay).toBe(today)
  })

  it('counts completed steps inside the window and ignores open ones', () => {
    const recap = buildWeeklyRecap(
      input({
        steps: [
          step('2026-11-30'),
          step('2026-12-02'),
          step('2026-12-02'),
          step('2026-12-04', false),
        ],
      }),
    )
    expect(recap.stepsDone).toBe(3)
    expect(recap.activeDays).toBe(2)
  })

  it('excludes activity from the day before the window', () => {
    const recap = buildWeeklyRecap(input({ steps: [step('2026-11-29')] }))
    expect(recap.stepsDone).toBe(0)
    expect(recap.previous.stepsDone).toBe(1)
  })

  it('compares against the seven days before the window', () => {
    const recap = buildWeeklyRecap(
      input({
        steps: [step('2026-11-23'), step('2026-11-25'), step('2026-11-29'), step('2026-12-01')],
      }),
    )
    expect(recap.previous).toEqual({ stepsDone: 3, activeDays: 3 })
    expect(recap.stepsDone).toBe(1)
  })

  it('counts a day once even with a step and a check-in', () => {
    const checkin: Checkin = { enrollmentId: 'e1', dayNumber: 6, dayKey: '2026-12-06' }
    const recap = buildWeeklyRecap(input({ steps: [step(today)], checkins: [checkin] }))
    expect(recap.activeDays).toBe(1)
    expect(recap.challengeCheckins).toBe(1)
  })

  it('computes XP from steps and check-ins using the same values as the app', () => {
    const checkins: Checkin[] = [
      { enrollmentId: 'e1', dayNumber: 1, dayKey: '2026-12-02' },
      { enrollmentId: 'e1', dayNumber: 2, dayKey: '2026-12-03' },
    ]
    const recap = buildWeeklyRecap(
      input({ steps: [step('2026-12-02'), step('2026-12-03')], checkins }),
    )
    expect(recap.xpEarned).toBe(2 * 10 + 2 * 15)
  })

  it('lists challenge highlights by check-in count', () => {
    const other: Challenge = { ...challenge, id: 'walk-20', title: 'Walk 20 minutes' }
    const recap = buildWeeklyRecap(
      input({
        challenges: [challenge, other],
        enrollments: [enrollment, { id: 'e2', challengeId: 'walk-20', startDay: '2026-12-01', status: 'active', durationDays: 7, xpReward: 100 }],
        checkins: [
          { enrollmentId: 'e2', dayNumber: 1, dayKey: '2026-12-02' },
          { enrollmentId: 'e1', dayNumber: 1, dayKey: '2026-12-02' },
          { enrollmentId: 'e1', dayNumber: 2, dayKey: '2026-12-03' },
        ],
      }),
    )
    expect(recap.challenges).toEqual([
      { title: 'Read 10 pages a day', checkins: 2 },
      { title: 'Walk 20 minutes', checkins: 1 },
    ])
  })

  it('reports the current streak measured from the end of the window', () => {
    const recap = buildWeeklyRecap(
      input({ steps: [step('2026-12-04'), step('2026-12-05'), step(today)] }),
    )
    expect(recap.streak).toBe(3)
  })

  it('places badges by their date in the user timezone', () => {
    // 20:00 UTC on Nov 29 is 01:30 on Nov 30 in Kolkata, which is inside the window.
    const badge: Badge = { key: 'first_step', earnedAt: '2026-11-29T20:00:00Z' }
    expect(buildWeeklyRecap(input({ timezone: 'Asia/Kolkata', badges: [badge] })).badges).toEqual([
      'first_step',
    ])
    expect(buildWeeklyRecap(input({ timezone: 'UTC', badges: [badge] })).badges).toEqual([])
  })
})

describe('recapHeadline', () => {
  function recapWith(activeDays: number): WeeklyRecap {
    return {
      startDay: '2026-11-30',
      endDay: today,
      stepsDone: activeDays,
      activeDays,
      challengeCheckins: 0,
      xpEarned: 0,
      streak: 0,
      badges: [],
      challenges: [],
      previous: { stepsDone: 0, activeDays: 0 },
    }
  }

  it('encourages a quiet week without shaming it', () => {
    expect(recapHeadline(recapWith(0))).toMatch(/start today/)
  })

  it('celebrates a full week', () => {
    expect(recapHeadline(recapWith(7))).toMatch(/Every single day/)
  })

  it('uses singular and plural correctly for small counts', () => {
    expect(recapHeadline(recapWith(1))).toBe('1 active day. Each one counts.')
    expect(recapHeadline(recapWith(2))).toBe('2 active days. Each one counts.')
  })
})

describe('buildWeeklyRecap challenge highlights', () => {
  const second: Challenge = { ...challenge, id: 'walk', title: 'Walk daily' }
  const walkRun: Enrollment = { ...enrollment, id: 'e2', challengeId: 'walk' }
  const checkin = (enrollmentId: string, dayNumber: number, dayKey: string): Checkin => ({ enrollmentId, dayNumber, dayKey })

  it('leaves out check-ins whose run or challenge can no longer be found', () => {
    const recap = buildWeeklyRecap(
      input({
        challenges: [challenge],
        enrollments: [enrollment, { ...enrollment, id: 'e3', challengeId: 'gone' }],
        checkins: [
          checkin('e1', 1, '2026-12-05'),
          checkin('missing-run', 1, '2026-12-05'),
          checkin('e3', 1, '2026-12-05'),
        ],
      }),
    )
    expect(recap.challenges).toEqual([{ title: 'Read 10 pages a day', checkins: 1 }])
    // They still count as activity and XP: the person did check in.
    expect(recap.challengeCheckins).toBe(3)
  })

  it('lists the challenge with the most check-ins first, and ties in alphabetical order', () => {
    const recap = buildWeeklyRecap(
      input({
        challenges: [challenge, second],
        enrollments: [enrollment, walkRun],
        checkins: [
          checkin('e1', 1, '2026-12-04'),
          checkin('e2', 1, '2026-12-04'),
          checkin('e2', 2, '2026-12-05'),
          checkin('e1', 2, '2026-12-05'),
          checkin('e2', 3, '2026-12-06'),
        ],
      }),
    )
    expect(recap.challenges).toEqual([
      { title: 'Walk daily', checkins: 3 },
      { title: 'Read 10 pages a day', checkins: 2 },
    ])

    const tied = buildWeeklyRecap(
      input({
        challenges: [challenge, second],
        enrollments: [enrollment, walkRun],
        checkins: [checkin('e2', 1, '2026-12-05'), checkin('e1', 1, '2026-12-05')],
      }),
    )
    expect(tied.challenges.map((c) => c.title)).toEqual(['Read 10 pages a day', 'Walk daily'])
  })
})

