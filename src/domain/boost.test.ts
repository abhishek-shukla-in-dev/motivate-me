import { describe, expect, it } from 'vitest'
import type { Boost } from '../data/types'
import { addDays } from '../lib/time'
import {
  boostThemes,
  MAX_BOOST_THEMES,
  MIN_THEMED_BOOSTS,
  pickDailyBoost,
  themedBoosts,
} from './boost'

const make = (id: string, ...tags: string[]): Boost => ({ id, text: `Boost ${id}`, author: 'Me', tags })

const FOCUS = Array.from({ length: 6 }, (_, i) => make(`f${i}`, 'focus'))
const REST = Array.from({ length: 6 }, (_, i) => make(`r${i}`, 'rest'))
const FEW = [make('x1', 'rare'), make('x2', 'rare')]
const LIBRARY = [...FOCUS, ...REST, ...FEW]
const DAY = '2026-12-07'

describe('boostThemes', () => {
  it('lists each tag once, sorted, including tags the owner added', () => {
    expect(boostThemes([make('a', 'rest', 'focus'), make('b', 'focus'), make('c', 'Zen')])).toEqual(['focus', 'rest', 'Zen'])
  })

  it('is empty for no boosts or boosts without tags', () => {
    expect(boostThemes([])).toEqual([])
    expect(boostThemes([make('a')])).toEqual([])
  })

  it('limits a person to three themes, and a theme needs five boosts to narrow the choice', () => {
    expect(MAX_BOOST_THEMES).toBe(3)
    expect(MIN_THEMED_BOOSTS).toBe(5)
  })
})

describe('themedBoosts', () => {
  it('keeps everything when no theme is chosen', () => {
    expect(themedBoosts(LIBRARY, [])).toEqual(LIBRARY)
  })

  it('keeps only boosts that carry a chosen theme', () => {
    expect(themedBoosts(LIBRARY, ['focus'])).toEqual(FOCUS)
  })

  it('combines several themes', () => {
    expect(themedBoosts(LIBRARY, ['focus', 'rest'])).toEqual([...FOCUS, ...REST])
  })

  it('matches a boost that has several tags if any one is chosen', () => {
    const mixed = [...REST, make('m', 'focus', 'rest')]
    expect(themedBoosts([...mixed, ...FOCUS], ['rest'])).toEqual(mixed)
  })

  it('falls back to everything when too few boosts match, and at exactly the minimum it narrows', () => {
    expect(themedBoosts(LIBRARY, ['rare'])).toBe(LIBRARY)
    expect(themedBoosts(LIBRARY, ['not-a-tag'])).toBe(LIBRARY)

    const exactly = Array.from({ length: MIN_THEMED_BOOSTS }, (_, i) => make(`e${i}`, 'edge'))
    expect(themedBoosts([...REST, ...exactly], ['edge'])).toEqual(exactly)
    const oneShort = exactly.slice(1)
    expect(themedBoosts([...REST, ...oneShort], ['edge'])).toEqual([...REST, ...oneShort])
  })
})

describe('pickDailyBoost with themes', () => {
  it('picks only from the chosen theme, every day of a long stretch', () => {
    for (let i = 0; i < 40; i++) {
      const boost = pickDailyBoost(LIBRARY, 'user-a', addDays(DAY, i), 0, ['focus'])
      expect(boost?.tags).toEqual(['focus'])
    }
  })

  it('stays the same all day for the same themes', () => {
    const first = pickDailyBoost(LIBRARY, 'user-a', DAY, 0, ['rest'])
    expect(pickDailyBoost(LIBRARY, 'user-a', DAY, 0, ['rest'])).toEqual(first)
  })

  it('is exactly the old pick when no theme is chosen', () => {
    for (let i = 0; i < 20; i++) {
      const day = addDays(DAY, i)
      expect(pickDailyBoost(LIBRARY, 'user-a', day, 0, [])).toEqual(pickDailyBoost(LIBRARY, 'user-a', day, 0))
    }
  })

  it('goes through every boost of the theme before repeating one', () => {
    const seen = new Set<string>()
    for (let i = 0; i < FOCUS.length; i++) seen.add(pickDailyBoost(LIBRARY, 'user-a', addDays(DAY, i), 0, ['focus'])!.id)
    expect(seen.size).toBe(FOCUS.length)
  })

  it('keeps extra pulls inside the theme', () => {
    for (const offset of [0, 1, 2, 3]) {
      expect(pickDailyBoost(LIBRARY, 'user-a', DAY, offset, ['focus'])?.tags).toEqual(['focus'])
    }
  })

  it('uses the whole library when the theme has too few boosts', () => {
    const picked = new Set<string>()
    for (let i = 0; i < LIBRARY.length; i++) picked.add(pickDailyBoost(LIBRARY, 'user-a', addDays(DAY, i), 0, ['rare'])!.id)
    expect(picked.size).toBe(LIBRARY.length)
  })

  it('returns nothing for an empty library, with or without themes', () => {
    expect(pickDailyBoost([], 'user-a', DAY, 0, ['focus'])).toBeUndefined()
  })
})
