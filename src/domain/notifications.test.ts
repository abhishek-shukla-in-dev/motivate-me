import { describe, expect, it } from 'vitest'
import {
  badgeEarnedNotification,
  challengeCheckinNotification,
  challengeCompletedNotification,
  challengeJoinedNotification,
  formatRelativeTime,
  goalAddedNotification,
  goalCompletedNotification,
  profileUpdatedNotification,
  stepAddedNotification,
  stepCompletedNotification,
  wallPostedNotification,
} from './notifications'

describe('notification builders', () => {
  it('builds step added and step completed payloads', () => {
    expect(stepAddedNotification('Drink water')).toEqual({
      kind: 'step_added',
      title: 'Tiny step added',
      body: 'Drink water',
      href: '/',
    })
    expect(stepAddedNotification('Stretch', 'Weekdays')).toEqual({
      kind: 'step_added',
      title: 'Tiny step added',
      body: 'Stretch · Weekdays',
      href: '/',
    })
    expect(stepCompletedNotification('Drink water')).toEqual({
      kind: 'step_completed',
      title: 'Step completed (+10 XP)',
      body: 'Drink water',
      href: '/',
    })
  })

  it('builds goal, challenge, badge, wall, and profile payloads', () => {
    expect(goalAddedNotification('Write draft')).toEqual({
      kind: 'goal_added',
      title: 'Goal created',
      body: 'Write draft',
      href: '/goals',
    })
    expect(goalCompletedNotification('Write draft')).toEqual({
      kind: 'goal_completed',
      title: 'Goal completed',
      body: 'Write draft',
      href: '/goals',
    })
    expect(challengeJoinedNotification('7-day walk')).toEqual({
      kind: 'challenge_joined',
      title: 'Joined challenge',
      body: '7-day walk',
      href: '/challenges',
    })
    expect(challengeCheckinNotification('7-day walk', 3, 7)).toEqual({
      kind: 'challenge_checkin',
      title: 'Challenge check-in (+15 XP)',
      body: '7-day walk · Day 3 of 7',
      href: '/challenges',
    })
    expect(challengeCompletedNotification('7-day walk', 50)).toEqual({
      kind: 'challenge_completed',
      title: 'Challenge completed (+50 XP bonus)',
      body: '7-day walk',
      href: '/challenges',
    })
    expect(badgeEarnedNotification('First step', 'Finish your first tiny step.')).toEqual({
      kind: 'badge_earned',
      title: 'Badge earned: First step',
      body: 'Finish your first tiny step.',
      href: '/profile',
    })
    expect(wallPostedNotification()).toEqual({
      kind: 'wall_posted',
      title: 'Posted on the Wall',
      body: 'Your anonymous note of encouragement is live.',
      href: '/wall',
    })
    expect(profileUpdatedNotification('Display name updated to Asha.')).toEqual({
      kind: 'profile_updated',
      title: 'Profile updated',
      body: 'Display name updated to Asha.',
      href: '/profile',
    })
  })

  it('clips overly long text cleanly with an ellipsis', () => {
    const long = 'a '.repeat(200)
    const built = goalAddedNotification(long)
    expect(built.body!.length).toBeLessThanOrEqual(240)
    expect(built.body!.endsWith('…')).toBe(true)
  })
})

describe('formatRelativeTime', () => {
  const now = new Date('2026-12-10T12:00:00Z')

  it('formats seconds, minutes, hours, days, and older dates', () => {
    expect(formatRelativeTime('2026-12-10T11:59:30Z', now)).toBe('Just now')
    expect(formatRelativeTime('2026-12-10T12:05:00Z', now)).toBe('Just now')
    expect(formatRelativeTime('2026-12-10T11:55:00Z', now)).toBe('5m ago')
    expect(formatRelativeTime('2026-12-10T09:00:00Z', now)).toBe('3h ago')
    expect(formatRelativeTime('2026-12-08T12:00:00Z', now)).toBe('2d ago')
    expect(formatRelativeTime('2026-12-01T12:00:00Z', now)).toBe('Dec 1')
    expect(formatRelativeTime('not-a-date', now)).toBe('')
  })
})
