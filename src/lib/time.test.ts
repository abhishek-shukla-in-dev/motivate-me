import { describe, expect, it } from 'vitest'
import { addDays, dayKeyFor, daysBetween, isValidTimezone } from './time'

describe('dayKeyFor', () => {
  it('uses the timezone, not UTC, to decide the calendar day', () => {
    // 2026-12-06 20:30 UTC is already 2026-12-07 in Tokyo (UTC+9).
    const instant = new Date('2026-12-06T20:30:00Z')
    expect(dayKeyFor(instant, 'UTC')).toBe('2026-12-06')
    expect(dayKeyFor(instant, 'Asia/Tokyo')).toBe('2026-12-07')
  })
})

describe('addDays and daysBetween', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('counts whole days in both directions', () => {
    expect(daysBetween('2026-12-01', '2026-12-08')).toBe(7)
    expect(daysBetween('2026-12-08', '2026-12-01')).toBe(-7)
  })
})

describe('isValidTimezone', () => {
  it('accepts IANA names and rejects garbage', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true)
    expect(isValidTimezone('Not/AZone')).toBe(false)
  })
})
