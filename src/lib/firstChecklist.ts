const PREFIX = 'motivate-me:first-checklist:'

/*
 * Shown after the first tiny step, until the person dismisses it or takes the
 * optional next step (a challenge or a buddy). Lives in localStorage so a
 * refresh in the same browser still shows it. Cleared on sign-out.
 * Storage can be unavailable, so every call degrades to "not pending".
 */

export function isFirstChecklistPending(userId: string): boolean {
  try {
    return localStorage.getItem(PREFIX + userId) === '1'
  } catch {
    return false
  }
}

export function markFirstChecklistPending(userId: string): void {
  try {
    localStorage.setItem(PREFIX + userId, '1')
  } catch {
    // The checklist simply does not appear. The first win itself still counts.
  }
}

export function dismissFirstChecklist(userId: string): void {
  try {
    localStorage.removeItem(PREFIX + userId)
  } catch {
    // It may show once more. Dismissing again tries the same write.
  }
}

export function resetFirstChecklists(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Nothing to reset if storage is unavailable.
  }
}
