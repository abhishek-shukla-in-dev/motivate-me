import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../domain/actions'
import { fetchGoalIdeas } from './goalIdeas'
import { fetchStepIdeas } from './stepIdeas'

/**
 * The two clients that ask the server for ideas (goal ideas and step ideas) work the same way,
 * so they are tested together: they ask the server function, check the reply again on this
 * side, and turn every failure into a message a person can read.
 */

const backend = vi.hoisted(() => ({
  configured: true,
  invoke: vi.fn(),
  hasClient: true,
}))

vi.mock('./supabase', () => ({
  get isSupabaseConfigured() {
    return backend.configured
  },
  get supabase() {
    return backend.hasClient ? { functions: { invoke: backend.invoke } } : null
  },
}))

const GOAL_UNAVAILABLE = 'Goal ideas are unavailable right now. Write your own goal above.'
const STEP_UNAVAILABLE = 'Step ideas are unavailable right now. Write your own step below.'

function serverSaid(message: string, status = 429) {
  return { error: { context: new Response(JSON.stringify({ error: message }), { status }) } }
}

describe('fetchGoalIdeas', () => {
  beforeEach(() => {
    backend.hasClient = true
    backend.invoke.mockReset()
  })

  it('sends only the titles of the active goals', async () => {
    backend.invoke.mockResolvedValue({
      data: { ideas: [{ title: 'Learn to juggle', firstStep: 'Pick up two balls' }] },
      error: null,
    })

    await fetchGoalIdeas(['Run a mile', 'Read more'])

    expect(backend.invoke).toHaveBeenCalledWith('goal-ideas', { body: { goals: ['Run a mile', 'Read more'] } })
  })

  it('returns tidy ideas, drops repeats of existing goals and unusable entries, and keeps at most five', async () => {
    backend.invoke.mockResolvedValue({
      data: {
        ideas: [
          { title: '  Learn   to juggle ', firstStep: ' Pick up two balls ' },
          { title: 'run a MILE', firstStep: 'Already have this goal' },
          { title: 'Learn to juggle', firstStep: 'A repeat of the first' },
          { title: 'No step here' },
          'not an idea',
          { title: 'Cook one meal', firstStep: 'Read one recipe' },
          { title: 'Stretch', firstStep: 'Touch your toes' },
          { title: 'Walk', firstStep: 'Put on your shoes' },
          { title: 'Sketch', firstStep: 'Draw a circle' },
          { title: 'One too many', firstStep: 'Never shown' },
        ],
      },
      error: null,
    })

    const ideas = await fetchGoalIdeas(['Run a mile'])

    expect(ideas).toEqual([
      { title: 'Learn to juggle', firstStep: 'Pick up two balls' },
      { title: 'Cook one meal', firstStep: 'Read one recipe' },
      { title: 'Stretch', firstStep: 'Touch your toes' },
      { title: 'Walk', firstStep: 'Put on your shoes' },
      { title: 'Sketch', firstStep: 'Draw a circle' },
    ])
  })

  it('says ideas are unavailable when there is no server to ask', async () => {
    backend.hasClient = false
    await expect(fetchGoalIdeas([])).rejects.toThrow(GOAL_UNAVAILABLE)
    expect(backend.invoke).not.toHaveBeenCalled()
  })

  it('passes on the server\'s own message, such as the daily limit', async () => {
    backend.invoke.mockResolvedValue(serverSaid('You have used all 10 ideas for today.'))
    const failure = await fetchGoalIdeas([]).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('You have used all 10 ideas for today.')
  })

  it('says ideas are unavailable when the server gave no readable reason', async () => {
    backend.invoke.mockResolvedValue({ error: new Error('Failed to send a request') })
    await expect(fetchGoalIdeas([])).rejects.toThrow(GOAL_UNAVAILABLE)
  })

  it.each([
    ['an empty list', { ideas: [] }],
    ['no list', {}],
    ['nothing', null],
    ['only ideas that repeat existing goals', { ideas: [{ title: 'Run a mile', firstStep: 'Go' }] }],
  ])('says ideas are unavailable when the reply holds %s', async (_label, data) => {
    backend.invoke.mockResolvedValue({ data, error: null })
    const failure = await fetchGoalIdeas(['Run a mile']).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe(GOAL_UNAVAILABLE)
  })

  it('is offered only when sign-in is set up', async () => {
    backend.configured = true
    vi.resetModules()
    expect((await import('./goalIdeas')).askForGoalIdeas).toBeTypeOf('function')

    backend.configured = false
    vi.resetModules()
    expect((await import('./goalIdeas')).askForGoalIdeas).toBeUndefined()
    backend.configured = true
  })
})

describe('fetchStepIdeas', () => {
  beforeEach(() => {
    backend.hasClient = true
    backend.invoke.mockReset()
  })

  it('sends only the goal title', async () => {
    backend.invoke.mockResolvedValue({ data: { steps: ['Put on your shoes'] }, error: null })

    await fetchStepIdeas('Run a mile')

    expect(backend.invoke).toHaveBeenCalledWith('step-ideas', { body: { goal: 'Run a mile' } })
  })

  it('returns tidy distinct steps, at most three', async () => {
    backend.invoke.mockResolvedValue({
      data: { steps: ['  Put on   your shoes ', 'put on your shoes', 7, '', 'Step outside', 'Walk to the corner', 'Never shown'] },
      error: null,
    })

    expect(await fetchStepIdeas('Run a mile')).toEqual(['Put on your shoes', 'Step outside', 'Walk to the corner'])
  })

  it('says ideas are unavailable when there is no server to ask', async () => {
    backend.hasClient = false
    await expect(fetchStepIdeas('Run a mile')).rejects.toThrow(STEP_UNAVAILABLE)
    expect(backend.invoke).not.toHaveBeenCalled()
  })

  it('passes on the server\'s own message, such as the daily limit', async () => {
    backend.invoke.mockResolvedValue(serverSaid('Step ideas are paused right now.', 503))
    const failure = await fetchStepIdeas('Run a mile').catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe('Step ideas are paused right now.')
  })

  it('says ideas are unavailable when the server gave no readable reason', async () => {
    backend.invoke.mockResolvedValue({ error: new Error('Failed to send a request') })
    await expect(fetchStepIdeas('Run a mile')).rejects.toThrow(STEP_UNAVAILABLE)
  })

  it.each([
    ['an empty list', { steps: [] }],
    ['no list', {}],
    ['nothing', null],
    ['only unusable steps', { steps: [1, null, '   '] }],
  ])('says ideas are unavailable when the reply holds %s', async (_label, data) => {
    backend.invoke.mockResolvedValue({ data, error: null })
    const failure = await fetchStepIdeas('Run a mile').catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(UserError)
    expect((failure as Error).message).toBe(STEP_UNAVAILABLE)
  })

  it('is offered only when sign-in is set up', async () => {
    backend.configured = true
    vi.resetModules()
    expect((await import('./stepIdeas')).suggestIdeas).toBeTypeOf('function')

    backend.configured = false
    vi.resetModules()
    expect((await import('./stepIdeas')).suggestIdeas).toBeUndefined()
    backend.configured = true
  })
})
