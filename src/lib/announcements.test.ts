import { beforeEach, describe, expect, it } from 'vitest'
import { dismissAnnouncement, loadDismissedAnnouncements } from './announcements'

describe('dismissed announcements', () => {
  beforeEach(() => localStorage.clear())

  it('remembers each dismissal in this browser', () => {
    dismissAnnouncement(3)
    dismissAnnouncement(5)
    expect([...loadDismissedAnnouncements()].sort()).toEqual([3, 5])
  })

  it('ignores saved values that are not a list of ids', () => {
    localStorage.setItem('motivate-me:dismissed-announcements', '{"oops": true}')
    expect(loadDismissedAnnouncements().size).toBe(0)
    localStorage.setItem('motivate-me:dismissed-announcements', 'not json')
    expect(loadDismissedAnnouncements().size).toBe(0)
  })

  it('keeps only the most recent 50 dismissals', () => {
    for (let id = 1; id <= 60; id++) dismissAnnouncement(id)
    const dismissed = loadDismissedAnnouncements()
    expect(dismissed.size).toBe(50)
    expect(dismissed.has(60)).toBe(true)
    expect(dismissed.has(1)).toBe(false)
  })
})
