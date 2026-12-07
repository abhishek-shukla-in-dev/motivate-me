import { describe, expect, it } from 'vitest'
import { FREEZE_EARN_EVERY, MAX_FREEZES, streakStatus } from './streaks'

/** Consecutive days starting at `from`, n of them. */
function run(from: string, n: number): string[] {
  const out: string[] = []
  const date = new Date(`${from}T00:00:00Z`)
  for (let i = 0; i < n; i++) {
    out.push(date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return out
}

describe('streakStatus', () => {
  it('starts with two freezes and no streak for someone who has not finished a step', () => {
    expect(streakStatus([], '2026-12-06')).toEqual({
      streak: 0,
      freezesLeft: MAX_FREEZES,
      freezeDays: [],
      previousRun: 0,
    })
  })

  it('a missed day inside a run is covered by a freeze and the streak carries on', () => {
    // Done 1-3 Dec, missed 4 Dec, done 5 and 6 Dec.
    const days = [...run('2026-12-01', 3), '2026-12-05', '2026-12-06']
    const status = streakStatus(days, '2026-12-06')
    expect(status.streak).toBe(5)
    expect(status.freezesLeft).toBe(MAX_FREEZES - 1)
    expect(status.freezeDays).toEqual(['2026-12-04'])
  })

  it('a run survives two missed days, then ends on the third', () => {
    // Done 1-4 Dec, missed 5, 6 and 7 Dec. Today (8 Dec) is not done yet.
    const status = streakStatus(run('2026-12-01', 4), '2026-12-08')
    expect(status).toMatchObject({ streak: 0, freezesLeft: 0, previousRun: 4 })
    expect(status.freezeDays).toEqual(['2026-12-05', '2026-12-06'])
  })

  it('stays alive from yesterday while today has no completed step', () => {
    // Today is not missed yet, so no freeze is spent.
    const status = streakStatus(run('2026-12-04', 2), '2026-12-06')
    expect(status.streak).toBe(2)
    expect(status.freezesLeft).toBe(MAX_FREEZES)
  })

  it('finishing a step today counts today', () => {
    expect(streakStatus(run('2026-12-04', 3), '2026-12-06').streak).toBe(3)
  })

  it('a freeze comes back after a week of finished days', () => {
    // Use one freeze on 4 Dec, then finish every day from 5 Dec on.
    const days = [...run('2026-12-01', 3), ...run('2026-12-05', FREEZE_EARN_EVERY + 1)]
    const status = streakStatus(days, '2026-12-12')
    expect(status.freezesLeft).toBe(MAX_FREEZES)
    expect(status.streak).toBe(3 + FREEZE_EARN_EVERY + 1)
  })

  it('never holds more than the maximum freezes', () => {
    const status = streakStatus(run('2026-12-01', 30), '2026-12-30')
    expect(status.freezesLeft).toBe(MAX_FREEZES)
  })

  it('remembers the length of the run that ended most recently', () => {
    // Run of 2 ends, a gap of three days with no freezes left, then a new run of 1.
    const days = [...run('2026-11-20', 2), ...run('2026-11-27', 1)]
    const status = streakStatus(days, '2026-11-27')
    expect(status.streak).toBe(1)
    expect(status.previousRun).toBe(2)
  })

  it('ignores days after today', () => {
    expect(streakStatus(['2026-12-07'], '2026-12-06')).toMatchObject({ streak: 0, previousRun: 0 })
  })
})
