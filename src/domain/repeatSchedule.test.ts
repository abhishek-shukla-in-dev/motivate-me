import { describe, expect, it } from 'vitest'
import {
  ALL_WEEKDAYS,
  formatRepeatSchedule,
  isScheduledOn,
  normalizeDaysOfWeek,
  sameDays,
  WEEKDAYS_ONLY,
  WEEKENDS_ONLY,
} from './repeatSchedule'

describe('repeatSchedule', () => {
  it('normalizes weekdays: keeps 1..7, deduplicates, and sorts Mon..Sun', () => {
    expect(normalizeDaysOfWeek([5, 1, 3, 1, 0, 8, 2.5])).toEqual([1, 3, 5])
    expect(normalizeDaysOfWeek(null)).toEqual([])
    expect(normalizeDaysOfWeek(undefined)).toEqual([])
  })

  it('checks whether a calendar day matches the schedule', () => {
    // 2026-12-07 is Monday (1), 2026-12-12 is Saturday (6), 2026-12-13 is Sunday (7).
    expect(isScheduledOn(WEEKDAYS_ONLY, '2026-12-07')).toBe(true)
    expect(isScheduledOn(WEEKDAYS_ONLY, '2026-12-12')).toBe(false)
    expect(isScheduledOn(WEEKENDS_ONLY, '2026-12-13')).toBe(true)
    expect(isScheduledOn([1, 3, 5], '2026-12-09')).toBe(true)
    expect(isScheduledOn([1, 3, 5], '2026-12-08')).toBe(false)
  })

  it('formats presets and custom day combinations clearly', () => {
    expect(formatRepeatSchedule(ALL_WEEKDAYS)).toBe('Every day')
    expect(formatRepeatSchedule([])).toBe('Every day')
    expect(formatRepeatSchedule(WEEKDAYS_ONLY)).toBe('Weekdays')
    expect(formatRepeatSchedule(WEEKENDS_ONLY)).toBe('Weekends')
    expect(formatRepeatSchedule([5, 1, 3])).toBe('Mon, Wed, Fri')
  })

  it('compares two schedules element-by-element', () => {
    expect(sameDays([1, 3, 5], [1, 3, 5])).toBe(true)
    expect(sameDays([1, 3], [1, 3, 5])).toBe(false)
    expect(sameDays([1, 2], [1, 3])).toBe(false)
  })
})
