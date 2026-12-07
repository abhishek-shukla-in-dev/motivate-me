/**
 * Announcements a person has dismissed. Kept in this browser only, so dismissing
 * never reaches the server and never identifies anyone.
 */
const STORAGE_KEY = 'motivate-me:dismissed-announcements'

export function loadDismissedAnnouncements(): Set<number> {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is number => typeof id === 'number'))
  } catch {
    return new Set()
  }
}

export function dismissAnnouncement(id: number): Set<number> {
  const dismissed = loadDismissedAnnouncements()
  dismissed.add(id)
  // Keep the list short: only the most recent dismissals matter.
  const trimmed = [...dismissed].slice(-50)
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
  return new Set(trimmed)
}
