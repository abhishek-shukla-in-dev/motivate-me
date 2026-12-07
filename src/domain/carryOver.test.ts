import { describe, expect, it } from 'vitest'
import type { TinyStep } from '../data/types'
import { CARRY_OVER_DAYS, carryOverSteps } from './carryOver'

const TODAY = '2026-12-10'
const ACTIVE = new Set(['g1'])

function step(overrides: Partial<TinyStep> & { id: string }): TinyStep {
  return {
    goalId: 'g1',
    text: overrides.id,
    scheduledFor: '2026-12-09',
    completedAt: null,
    repeatingId: null,
    ...overrides,
  }
}

describe('carryOverSteps', () => {
  it('offers unfinished steps from earlier days, most recent first', () => {
    const steps = [
      step({ id: 'old', scheduledFor: '2026-12-07' }),
      step({ id: 'yesterday', scheduledFor: '2026-12-09' }),
    ]
    expect(carryOverSteps(steps, ACTIVE, TODAY).map((s) => s.id)).toEqual(['yesterday', 'old'])
  })

  it('ignores today, the future and finished steps', () => {
    const steps = [
      step({ id: 'today', scheduledFor: TODAY }),
      step({ id: 'future', scheduledFor: '2026-12-11' }),
      step({ id: 'done', completedAt: '2026-12-09T10:00:00Z' }),
    ]
    expect(carryOverSteps(steps, ACTIVE, TODAY)).toEqual([])
  })

  it('ignores repeating copies, so a habit is never offered twice', () => {
    expect(carryOverSteps([step({ id: 'habit', repeatingId: 'r1' })], ACTIVE, TODAY)).toEqual([])
  })

  it('ignores steps of archived goals', () => {
    expect(carryOverSteps([step({ id: 'x', goalId: 'archived' })], ACTIVE, TODAY)).toEqual([])
  })

  it('stops offering a step after the carry-over window', () => {
    const edge = step({ id: 'edge', scheduledFor: '2026-12-03' })
    const stale = step({ id: 'stale', scheduledFor: '2026-12-02' })
    expect(CARRY_OVER_DAYS).toBe(7)
    expect(carryOverSteps([edge, stale], ACTIVE, TODAY).map((s) => s.id)).toEqual(['edge'])
  })
})
