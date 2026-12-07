import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadReminderSettings,
  localClock,
  saveReminderSettings,
  shouldFireReminder,
  type ReminderSettings,
} from './reminders'

const base: ReminderSettings = { enabled: true, time: '09:00' }

describe('reminders', () => {
  it('reads the clock in the user timezone', () => {
    // 03:30 UTC is 09:00 in Asia/Kolkata (UTC+5:30).
    const instant = new Date('2026-12-06T03:30:00Z')
    expect(localClock(instant, 'Asia/Kolkata')).toBe('09:00')
    expect(localClock(instant, 'UTC')).toBe('03:30')
  })

  it('fires once the configured time has passed', () => {
    const afterNine = new Date('2026-12-06T03:45:00Z') // 09:15 in Kolkata
    expect(shouldFireReminder(base, afterNine, 'Asia/Kolkata', '2026-12-06')).toBe(true)
  })

  it('does not fire before the configured time', () => {
    const beforeNine = new Date('2026-12-06T03:00:00Z') // 08:30 in Kolkata
    expect(shouldFireReminder(base, beforeNine, 'Asia/Kolkata', '2026-12-06')).toBe(false)
  })

  it('fires at most once per day', () => {
    const afterNine = new Date('2026-12-06T03:45:00Z')
    const fired = { ...base, lastFiredDay: '2026-12-06' }
    expect(shouldFireReminder(fired, afterNine, 'Asia/Kolkata', '2026-12-06')).toBe(false)
  })

  it('never fires when disabled', () => {
    const afterNine = new Date('2026-12-06T03:45:00Z')
    expect(shouldFireReminder({ ...base, enabled: false }, afterNine, 'Asia/Kolkata', '2026-12-06')).toBe(false)
  })

  describe('saved settings', () => {
    beforeEach(() => localStorage.clear())

    it('starts switched off at 9 in the morning', () => {
      expect(loadReminderSettings()).toEqual({ enabled: false, time: '09:00' })
    })

    it('remembers what was saved, filling in anything missing', () => {
      saveReminderSettings({ enabled: true, time: '07:30', lastFiredDay: '2026-12-06' })
      expect(loadReminderSettings()).toEqual({ enabled: true, time: '07:30', lastFiredDay: '2026-12-06' })

      localStorage.setItem('motivate-me:reminder', JSON.stringify({ enabled: true }))
      expect(loadReminderSettings()).toEqual({ enabled: true, time: '09:00' })
    })

    it('falls back to the defaults when the saved text is damaged', () => {
      localStorage.setItem('motivate-me:reminder', '{not json')
      expect(loadReminderSettings()).toEqual({ enabled: false, time: '09:00' })
    })

    it('falls back to the defaults when storage cannot be read', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError')
      })
      expect(loadReminderSettings()).toEqual({ enabled: false, time: '09:00' })
      vi.restoreAllMocks()
    })
  })
})
