import { describe, expect, it } from 'vitest'
import { GOAL_IDEAS } from '../data/goalIdeas'
import {
  cleanExistingGoals,
  cleanGoalIdeas,
  extractGoalIdeas,
  goalIdeasFromResponse,
  MAX_EXISTING_GOALS,
  MAX_FIRST_STEP_LENGTH,
  MAX_GOAL_IDEAS,
  MAX_TITLE_LENGTH,
} from '../../supabase/functions/_shared/goalIdeas'
import { freshGoalIdeas } from './goalIdeas'

describe('curated goal ideas', () => {
  it('ships unique titles that fit the goal length limit, each with a first step', () => {
    expect(GOAL_IDEAS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(GOAL_IDEAS.map((i) => i.title.toLowerCase())).size).toBe(GOAL_IDEAS.length)
    for (const idea of GOAL_IDEAS) {
      expect(idea.title.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH)
      expect(idea.firstStep.length).toBeGreaterThan(0)
      expect(idea.firstStep.length).toBeLessThanOrEqual(MAX_FIRST_STEP_LENGTH)
    }
  })
})

describe('freshGoalIdeas', () => {
  const ideas = [
    { title: 'Read more', firstStep: 'a' },
    { title: 'Sleep better', firstStep: 'b' },
    { title: 'Meditate more', firstStep: 'c' },
  ]

  it('hides ideas whose title matches an active goal, ignoring case and spaces', () => {
    expect(freshGoalIdeas(ideas, ['  read MORE ', 'Something else']).map((i) => i.title)).toEqual([
      'Sleep better',
      'Meditate more',
    ])
  })

  it('keeps everything when no goal matches, and keeps the order', () => {
    expect(freshGoalIdeas(ideas, [])).toEqual(ideas)
  })
})

describe('cleanExistingGoals', () => {
  it('tidies titles, drops unusable ones and limits how many are sent', () => {
    expect(cleanExistingGoals(['  Read   more ', '', 42, 'x'.repeat(MAX_TITLE_LENGTH + 1)])).toEqual(['Read more'])
    const many = Array.from({ length: MAX_EXISTING_GOALS + 5 }, (_, i) => `Goal ${i}`)
    expect(cleanExistingGoals(many)).toHaveLength(MAX_EXISTING_GOALS)
  })
})

describe('cleanGoalIdeas', () => {
  it('keeps distinct usable ideas, up to the limit', () => {
    const values = [
      { title: 'Learn chess', firstStep: 'Open a chess board' },
      { title: 'learn CHESS', firstStep: 'Another step' },
      { title: 'Cook more', firstStep: 'Pick a recipe' },
      { title: 'Walk daily', firstStep: 'Put on your shoes' },
      { title: 'Journal', firstStep: 'Write a date' },
      { title: 'Extra', firstStep: 'Too many' },
      { title: 'Even more', firstStep: 'Also too many' },
    ]
    const ideas = cleanGoalIdeas(values)
    expect(ideas.map((i) => i.title)).toEqual(['Learn chess', 'Cook more', 'Walk daily', 'Journal', 'Extra'])
    expect(ideas).toHaveLength(MAX_GOAL_IDEAS)
  })

  it('drops ideas that duplicate an existing goal', () => {
    const ideas = cleanGoalIdeas(
      [
        { title: 'Read more', firstStep: 'Read a page' },
        { title: 'Sleep better', firstStep: 'Set an alarm' },
      ],
      ['read MORE'],
    )
    expect(ideas.map((i) => i.title)).toEqual(['Sleep better'])
  })

  it('drops non-objects, missing fields, empty and overlong text', () => {
    const values: unknown[] = [
      null,
      'Learn chess',
      { title: 'No step' },
      { title: '', firstStep: 'Step' },
      { title: 'Long title', firstStep: 'x'.repeat(MAX_FIRST_STEP_LENGTH + 1) },
      { title: 'x'.repeat(MAX_TITLE_LENGTH + 1), firstStep: 'Step' },
      { title: 'Good goal', firstStep: 'Good step' },
    ]
    expect(cleanGoalIdeas(values)).toEqual([{ title: 'Good goal', firstStep: 'Good step' }])
  })
})

describe('extractGoalIdeas', () => {
  it('finds the goals even when the model adds words around the JSON', () => {
    const reply = 'Sure! {"goals": [{"title": "Cook more", "firstStep": "Pick a recipe"}]} Enjoy.'
    expect(extractGoalIdeas(reply)).toEqual([{ title: 'Cook more', firstStep: 'Pick a recipe' }])
  })

  it('returns nothing for a reply that is not the expected JSON', () => {
    expect(extractGoalIdeas('I cannot help with that.')).toEqual([])
    expect(extractGoalIdeas('{"goals": "not a list"}')).toEqual([])
    expect(extractGoalIdeas('{"goals": [')).toEqual([])
    expect(extractGoalIdeas('{"steps": ["Open the notes"]}')).toEqual([])
  })

  it('leaves out goals the person already has', () => {
    const reply = '{"goals": [{"title": "Read more", "firstStep": "Read"}, {"title": "Cook", "firstStep": "Boil"}]}'
    expect(extractGoalIdeas(reply, ['Read more'])).toEqual([{ title: 'Cook', firstStep: 'Boil' }])
  })
})

describe('goalIdeasFromResponse', () => {
  it('validates the function response again on the app side', () => {
    expect(goalIdeasFromResponse({ ideas: [{ title: 'Cook', firstStep: 'Boil' }, { title: 3 }] })).toEqual([
      { title: 'Cook', firstStep: 'Boil' },
    ])
    expect(goalIdeasFromResponse(null)).toEqual([])
    expect(goalIdeasFromResponse({ error: 'nope' })).toEqual([])
  })
})
