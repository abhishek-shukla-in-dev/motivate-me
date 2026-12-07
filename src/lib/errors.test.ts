import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserError } from '../domain/actions'
import { friendlyError, functionErrorMessage } from './errors'

describe('friendlyError', () => {
  let logged: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a message written for people exactly as written, without logging it', () => {
    expect(friendlyError(new UserError('Keep goal names under 120 characters.'))).toBe(
      'Keep goal names under 120 characters.',
    )
    expect(logged).not.toHaveBeenCalled()
  })

  it.each([
    ['an ordinary error', new Error('relation "goals" does not exist')],
    ['a text', 'permission denied for table profiles'],
    ['nothing at all', undefined],
    ['an object from the server', { code: '42501', message: 'row-level security' }],
  ])('hides the details of %s, but logs them for the developer', (_label, thrown) => {
    expect(friendlyError(thrown)).toBe('Something went wrong. Please try again.')
    expect(logged).toHaveBeenCalledWith(thrown)
  })
})

describe('functionErrorMessage', () => {
  function failure(body: BodyInit | null, init?: ResponseInit): { context: Response } {
    return { context: new Response(body, init) }
  }

  it('reads the message a server function sent with its error response', async () => {
    const error = failure(JSON.stringify({ error: 'You have used all 10 ideas today.' }), { status: 429 })
    expect(await functionErrorMessage(error)).toBe('You have used all 10 ideas today.')
  })

  it.each([
    ['no error at all', null],
    ['an error with no response attached', new Error('Failed to send a request')],
    ['a context that is not a response', { context: { error: 'not a response' } }],
  ])('has nothing to say for %s', async (_label, error) => {
    expect(await functionErrorMessage(error)).toBeNull()
  })

  it.each([
    ['a body that is not JSON', 'upstream timeout'],
    ['an empty body', ''],
    ['JSON without an error field', JSON.stringify({ ok: false })],
    ['an error that is not text', JSON.stringify({ error: { code: 500 } })],
    ['JSON that is not an object', JSON.stringify('just text')],
  ])('has nothing to say for %s', async (_label, body) => {
    expect(await functionErrorMessage(failure(body, { status: 500 }))).toBeNull()
  })
})
