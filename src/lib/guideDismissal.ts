const PREFIX = 'motivate-me:guide-hidden:'

/*
 * The starting guide appears whenever a user has no goal or no step. Closing it
 * hides it only for the current login: this lives in sessionStorage (gone when
 * the tab closes) and is cleared on sign-out. Storage can be unavailable (private
 * browsing, blocked cookies), so every call degrades to "not hidden".
 */

export function isGuideHidden(userId: string): boolean {
  try {
    return sessionStorage.getItem(PREFIX + userId) === '1'
  } catch {
    return false
  }
}

export function hideGuide(userId: string): void {
  try {
    sessionStorage.setItem(PREFIX + userId, '1')
  } catch {
    // Not hidden next time, which is the safe direction to fail.
  }
}

/** Forgets every hidden guide, so the next login shows it again. */
export function resetHiddenGuides(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
    }
  } catch {
    // Nothing to reset if storage is unavailable.
  }
}
