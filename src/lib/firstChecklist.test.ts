import { beforeEach, describe, expect, it } from 'vitest'
import {
  dismissFirstChecklist,
  isFirstChecklistPending,
  markFirstChecklistPending,
  resetFirstChecklists,
} from './firstChecklist'

describe('firstChecklist', () => {
  beforeEach(() => {
    resetFirstChecklists()
  })

  it('stays pending until it is dismissed, and only for that person', () => {
    expect(isFirstChecklistPending('a')).toBe(false)
    markFirstChecklistPending('a')
    expect(isFirstChecklistPending('a')).toBe(true)
    expect(isFirstChecklistPending('b')).toBe(false)

    dismissFirstChecklist('a')
    expect(isFirstChecklistPending('a')).toBe(false)
  })

  it('reset clears every pending checklist', () => {
    markFirstChecklistPending('a')
    markFirstChecklistPending('b')
    resetFirstChecklists()
    expect(isFirstChecklistPending('a')).toBe(false)
    expect(isFirstChecklistPending('b')).toBe(false)
  })
})
