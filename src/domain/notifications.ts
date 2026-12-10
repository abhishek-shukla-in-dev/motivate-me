import type { NewNotification } from '../data/types'

/** Maximum notifications retained per user in both Postgres and local storage. */
export const MAX_NOTIFICATIONS = 100

/** Default number of notifications fetched for the header dropdown. */
export const DEFAULT_NOTIFICATION_LIMIT = 50

const MAX_TITLE = 120
const MAX_BODY = 240

function clip(text: string, max: number): string {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (clean.length <= max) return clean
  return `${clean.slice(0, max - 1).trimEnd()}…`
}

export function stepAddedNotification(text: string, scheduleLabel?: string): NewNotification {
  return {
    kind: 'step_added',
    title: 'Tiny step added',
    body: clip(scheduleLabel ? `${text} · ${scheduleLabel}` : text, MAX_BODY),
    href: '/',
  }
}

export function stepCompletedNotification(text: string, xp = 10): NewNotification {
  return {
    kind: 'step_completed',
    title: `Step completed (+${xp} XP)`,
    body: clip(text, MAX_BODY),
    href: '/',
  }
}

export function goalAddedNotification(title: string): NewNotification {
  return {
    kind: 'goal_added',
    title: 'Goal created',
    body: clip(title, MAX_BODY),
    href: '/goals',
  }
}

export function goalCompletedNotification(title: string): NewNotification {
  return {
    kind: 'goal_completed',
    title: 'Goal completed',
    body: clip(title, MAX_BODY),
    href: '/goals',
  }
}

export function challengeJoinedNotification(title: string): NewNotification {
  return {
    kind: 'challenge_joined',
    title: 'Joined challenge',
    body: clip(title, MAX_BODY),
    href: '/challenges',
  }
}

export function challengeCheckinNotification(
  title: string,
  dayNumber: number,
  durationDays: number,
  xp = 15,
): NewNotification {
  return {
    kind: 'challenge_checkin',
    title: `Challenge check-in (+${xp} XP)`,
    body: clip(`${title} · Day ${Math.min(dayNumber, durationDays)} of ${durationDays}`, MAX_BODY),
    href: '/challenges',
  }
}

export function challengeCompletedNotification(title: string, xpReward: number): NewNotification {
  return {
    kind: 'challenge_completed',
    title: clip(`Challenge completed (+${xpReward} XP bonus)`, MAX_TITLE),
    body: clip(title, MAX_BODY),
    href: '/challenges',
  }
}

export function badgeEarnedNotification(label: string, description: string): NewNotification {
  return {
    kind: 'badge_earned',
    title: clip(`Badge earned: ${label}`, MAX_TITLE),
    body: clip(description, MAX_BODY),
    href: '/profile',
  }
}

export function wallPostedNotification(): NewNotification {
  return {
    kind: 'wall_posted',
    title: 'Posted on the Wall',
    body: 'Your anonymous note of encouragement is live.',
    href: '/wall',
  }
}

export function profileUpdatedNotification(detail: string): NewNotification {
  return {
    kind: 'profile_updated',
    title: 'Profile updated',
    body: clip(detail, MAX_BODY),
    href: '/profile',
  }
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Formats an ISO timestamp as a short, calm relative label ("Just now", "5m ago", "2h ago", "Dec 7"). */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`
}
