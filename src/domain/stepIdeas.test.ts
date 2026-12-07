import { describe, expect, it } from 'vitest'
import {
  cleanGoal,
  cleanIdeas,
  extractIdeas,
  ideasFromResponse,
  MAX_IDEA_LENGTH,
  MAX_IDEAS,
} from '../../supabase/functions/_shared/stepIdeas'

describe('cleanGoal', () => {
  it('tidies the goal title and rejects unusable input', () => {
    expect(cleanGoal('  Write   a novel ')).toBe('Write a novel')
    expect(cleanGoal('   ')).toBeNull()
    expect(cleanGoal('x'.repeat(121))).toBeNull()
    expect(cleanGoal(42)).toBeNull()
    expect(cleanGoal(undefined)).toBeNull()
  })
})

describe('cleanIdeas', () => {
  it('keeps distinct, usable steps up to the limit', () => {
    const ideas = cleanIdeas(['Open the file', 'open   the FILE', 'Write one line', 'Read a page', 'Extra'])
    expect(ideas).toEqual(['Open the file', 'Write one line', 'Read a page'])
    expect(ideas).toHaveLength(MAX_IDEAS)
  })

  it('drops non-text, empty and overlong entries', () => {
    expect(cleanIdeas([null, '', '  ', 'x'.repeat(MAX_IDEA_LENGTH + 1), 7, 'Good step'])).toEqual(['Good step'])
  })
})

describe('extractIdeas', () => {
  it('finds the steps even when the model adds words around the JSON', () => {
    const reply = 'Here you go: {"steps": ["Open the notes", "Write a title"]} Good luck!'
    expect(extractIdeas(reply)).toEqual(['Open the notes', 'Write a title'])
  })

  it('returns nothing for a reply that is not the expected JSON', () => {
    expect(extractIdeas('Sorry, I cannot help with that.')).toEqual([])
    expect(extractIdeas('{"steps": "not a list"}')).toEqual([])
    expect(extractIdeas('{"steps": [')).toEqual([])
    expect(extractIdeas('{"other": ["Open the notes"]}')).toEqual([])
  })
})

describe('ideasFromResponse', () => {
  it('validates the function response again on the app side', () => {
    expect(ideasFromResponse({ steps: ['Open the notes', 3] })).toEqual(['Open the notes'])
    expect(ideasFromResponse(null)).toEqual([])
    expect(ideasFromResponse({ error: 'nope' })).toEqual([])
  })
})
