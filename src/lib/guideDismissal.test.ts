import { beforeEach, describe, expect, it } from 'vitest'
import { hideGuide, isGuideHidden, resetHiddenGuides } from './guideDismissal'

describe('guide dismissal', () => {
  beforeEach(() => sessionStorage.clear())

  it('is visible until hidden, per user', () => {
    expect(isGuideHidden('a')).toBe(false)
    hideGuide('a')
    expect(isGuideHidden('a')).toBe(true)
    expect(isGuideHidden('b')).toBe(false)
  })

  it('reset brings it back for everyone and leaves unrelated storage alone', () => {
    sessionStorage.setItem('unrelated', 'keep')
    hideGuide('a')
    hideGuide('b')
    resetHiddenGuides()
    expect(isGuideHidden('a')).toBe(false)
    expect(isGuideHidden('b')).toBe(false)
    expect(sessionStorage.getItem('unrelated')).toBe('keep')
  })
})
