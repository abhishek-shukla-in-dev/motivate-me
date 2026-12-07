import { describe, expect, it } from 'vitest'
import { describeTarget, isRealDay, MAX_TARGET_DAYS_AHEAD } from './goalTarget'

describe('isRealDay', () => {
  it('accepts real days, including a leap day', () => {
    expect(isRealDay('2026-12-07')).toBe(true)
    expect(isRealDay('2028-02-29')).toBe(true)
  })

  it('refuses days that do not exist and text that is not a day', () => {
    for (const bad of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-12-7', '12/07/2026', 'today', '']) {
      expect(isRealDay(bad), bad).toBe(false)
    }
  })
})

describe('describeTarget', () => {
  const today = '2026-12-07'

  it('counts the days left', () => {
    expect(describeTarget('2026-12-20', today)).toBe('13 days left')
    expect(describeTarget('2026-12-09', today)).toBe('2 days left')
  })

  it('says one day left, and today, in their own words', () => {
    expect(describeTarget('2026-12-08', today)).toBe('1 day left')
    expect(describeTarget('2026-12-07', today)).toBe('Target day is today')
  })

  it('is kind about a day that has passed and offers a new one', () => {
    expect(describeTarget('2026-12-06', today)).toBe('Target day was 1 day ago. Pick a new one whenever you like.')
    expect(describeTarget('2026-12-01', today)).toBe('Target day was 6 days ago. Pick a new one whenever you like.')
  })

  it('has a limit of three years', () => {
    expect(MAX_TARGET_DAYS_AHEAD).toBe(1095)
  })
})
