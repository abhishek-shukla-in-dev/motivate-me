import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissAnnouncement, loadDismissedAnnouncements } from './announcements'
import { hideGuide, isGuideHidden, resetHiddenGuides } from './guideDismissal'
import { dismissRecapCard, isRecapCardDismissed } from './recapCardDismissal'

/** Private browsing and blocked cookies can make every storage call throw. */
function blockStorage() {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)
  vi.spyOn(Object, 'keys').mockImplementation(blocked)
}

describe('recap card dismissal', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('is dismissed only for the week it was dismissed for', () => {
    expect(isRecapCardDismissed('2026-12-07')).toBe(false)
    dismissRecapCard('2026-12-07')
    expect(isRecapCardDismissed('2026-12-07')).toBe(true)
    expect(isRecapCardDismissed('2026-12-14')).toBe(false)
  })

  it('shows again next week, after a new dismissal replaces the old one', () => {
    dismissRecapCard('2026-12-07')
    dismissRecapCard('2026-12-14')
    expect(isRecapCardDismissed('2026-12-07')).toBe(false)
    expect(isRecapCardDismissed('2026-12-14')).toBe(true)
  })

  it('is never dismissed, and never throws, when storage is unavailable', () => {
    blockStorage()
    expect(() => dismissRecapCard('2026-12-07')).not.toThrow()
    expect(isRecapCardDismissed('2026-12-07')).toBe(false)
  })
})

describe('starting guide dismissal without storage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is never hidden, and never throws', () => {
    blockStorage()
    expect(() => hideGuide('a')).not.toThrow()
    expect(isGuideHidden('a')).toBe(false)
    expect(() => resetHiddenGuides()).not.toThrow()
  })
})

describe('announcement dismissal without storage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows nothing as dismissed when it cannot read', () => {
    blockStorage()
    expect(loadDismissedAnnouncements().size).toBe(0)
  })

  it('still reports the dismissal for this visit when it cannot save', () => {
    blockStorage()
    let dismissed = new Set<number>()
    expect(() => {
      dismissed = dismissAnnouncement(4)
    }).not.toThrow()
    expect([...dismissed]).toEqual([4])
  })
})
