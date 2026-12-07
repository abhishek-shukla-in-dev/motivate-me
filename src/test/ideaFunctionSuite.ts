import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MODEL } from '../../supabase/functions/_shared/stepIdeas'
import { callArgs, hasCall, type RecordedQuery } from './fakeSupabase'
import { ANON_KEY, backend, SERVICE_KEY } from './fakeSupabaseJs'
import { bodyOf, functionEnv, loadHandler, request, type Handler } from './loadFunction'

/*
 * The goal-ideas and step-ideas functions follow the same steps: check the caller,
 * check the owner's switch, check the per-person and whole-app limits, log the request,
 * call the model, record the outcome. This suite checks every one of those steps for a
 * function, so the two cannot drift apart. Each function adds its own checks beside it.
 */

export interface IdeaFunctionConfig {
  label: string
  load: () => Promise<unknown>
  /** A valid request body. */
  body: unknown
  /** What the model says when it gives usable ideas. */
  modelText: string
  /** What the function returns on success. */
  successBody: unknown
  /** Bodies the function must refuse with a 400, if it validates its input. */
  badBodies?: unknown[]
  pausedText: RegExp
  capText: RegExp
  limitText: RegExp
  /** Checks only this function has. They run inside the shared setup, so the backend is already arranged. */
  extras?: (context: IdeaFunctionContext) => void
}

export interface IdeaFunctionContext {
  call: (body?: unknown) => Promise<Response>
  handler: () => Handler
  /** What the function sent to the model on its first call, parsed. */
  sentToModel: () => { messages: Array<{ content: string }>; system: string; max_tokens: number }
  /** Replaces what the model says on the next call. */
  modelSays: (text: string) => void
}

const realFetch = globalThis.fetch

export function describeIdeaFunction(config: IdeaFunctionConfig): { fetchMock: () => ReturnType<typeof vi.fn> } {
  let handler: Handler
  let fetchMock: ReturnType<typeof vi.fn>

  const state = {
    userCount: 0,
    totalToday: 5,
    settings: [
      { key: 'step_ideas_enabled', value: true },
      { key: 'ai_daily_global_limit', value: 200 },
    ] as unknown[],
    settingsError: false,
    userCountError: false,
    totalError: false,
    logError: false,
  }

  const isCount = (q: RecordedQuery) => q.calls.some(([m]) => m === 'select') && q.calls.some(([m, a]) => m === 'select' && JSON.stringify(a[1] ?? {}).includes('head'))

  function arrange() {
    backend.reset()
    backend.user = { id: 'user-1' }
    state.userCount = 0
    state.totalToday = 5
    state.settings = [
      { key: 'step_ideas_enabled', value: true },
      { key: 'ai_daily_global_limit', value: 200 },
    ]
    state.settingsError = false
    state.userCountError = false
    state.totalError = false
    state.logError = false

    backend.callerRespond = (q) => {
      if (q.calls.some(([m]) => m === 'insert')) return state.logError ? { error: { message: 'log failed' } } : { data: { id: 'log-1' } }
      if (isCount(q)) return state.userCountError ? { error: { message: 'count failed' } } : { count: state.userCount }
      return { data: null }
    }
    backend.adminRespond = (q) => {
      if (q.name === 'app_settings') return state.settingsError ? { error: { message: 'settings failed' } } : { data: state.settings }
      if (q.calls.some(([m]) => m === 'update')) return { error: null }
      if (isCount(q)) return state.totalError ? { error: { message: 'total failed' } } : { count: state.totalToday }
      return { data: null }
    }

    functionEnv.ANTHROPIC_API_KEY = 'sk-test-secret'
    fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ content: [{ type: 'text', text: config.modelText }], usage: { input_tokens: 11, output_tokens: 22 } })),
    )
    vi.stubGlobal('fetch', fetchMock)
  }

  const call = (body: unknown = config.body) => handler(request(body))
  const recorded = () => backend.queries('admin').filter((q) => q.name === 'ai_requests' && q.calls.some(([m]) => m === 'update'))

  describe(`${config.label}: shared behaviour`, () => {
    beforeAll(async () => {
      functionEnv.SUPABASE_URL = 'http://localhost:54321'
      functionEnv.SUPABASE_ANON_KEY = ANON_KEY
      functionEnv.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY
      handler = await loadHandler(config.load)
    })

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      arrange()
    })

    afterEach(() => {
      vi.restoreAllMocks()
      vi.stubGlobal('fetch', realFetch)
    })

    it('answers a preflight request and refuses anything but POST', async () => {
      const preflight = await handler(request(null, { method: 'OPTIONS' }))
      expect(preflight.status).toBe(200)
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')
      expect((await handler(request(null, { method: 'GET' }))).status).toBe(405)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('refuses a caller who is not signed in, before anything else', async () => {
      backend.user = null
      const response = await call()
      expect(response.status).toBe(401)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(backend.queries('admin')).toHaveLength(0)
    })

    it('asks as the caller, with the caller\'s own token, and reads the owner\'s switches as admin', async () => {
      await call()
      const caller = backend.clients.find((c) => c.role === 'caller')
      expect(caller?.options?.global?.headers?.Authorization).toBe('Bearer caller-token')
      expect(backend.queries('admin').some((q) => q.name === 'app_settings')).toBe(true)
    })

    for (const [index, bad] of (config.badBodies ?? []).entries()) {
      it(`refuses an unusable request (case ${index + 1}) with a 400 and never calls the model`, async () => {
        const response = await call(bad)
        expect(response.status).toBe(400)
        expect(fetchMock).not.toHaveBeenCalled()
      })
    }

    it('stops with a 503 when the owner\'s switches cannot be read', async () => {
      state.settingsError = true
      const response = await call()
      expect(response.status).toBe(503)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops with a 503 when the owner has turned ideas off', async () => {
      state.settings = [{ key: 'step_ideas_enabled', value: false }, { key: 'ai_daily_global_limit', value: 200 }]
      const response = await call()
      expect(response.status).toBe(503)
      expect(String((await bodyOf(response)).error)).toMatch(config.pausedText)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops with a 500 when the person\'s own usage cannot be counted', async () => {
      state.userCountError = true
      const response = await call()
      expect(response.status).toBe(500)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops with a 429 once the person has used their daily allowance', async () => {
      state.userCount = 10
      const response = await call()
      expect(response.status).toBe(429)
      expect(String((await bodyOf(response)).error)).toMatch(config.limitText)
      expect(fetchMock).not.toHaveBeenCalled()
      const own = backend.queries('caller').find((q) => q.name === 'ai_requests' && isCount(q))
      expect(own && hasCall(own, 'eq', ['user_id', 'user-1'])).toBe(true)
    })

    it('allows the last request inside the allowance', async () => {
      state.userCount = 9
      expect((await call()).status).toBe(200)
    })

    it('stops with a 503 when the whole-app total cannot be counted', async () => {
      state.totalError = true
      expect((await call()).status).toBe(503)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops with a 503 once the whole app has reached the owner\'s daily cap', async () => {
      state.totalToday = 200
      const response = await call()
      expect(response.status).toBe(503)
      expect(String((await bodyOf(response)).error)).toMatch(config.capText)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('treats a missing cap as zero, which pauses requests', async () => {
      state.settings = [{ key: 'step_ideas_enabled', value: true }]
      expect((await call()).status).toBe(503)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('stops with a 500 when the request cannot be logged, and never calls the model', async () => {
      state.logError = true
      expect((await call()).status).toBe(500)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('logs the request for the person before it calls the model', async () => {
      await call()
      const insert = backend.queries('caller').find((q) => q.name === 'ai_requests' && q.calls.some(([m]) => m === 'insert'))
      expect(insert && callArgs(insert, 'insert')).toEqual([{ user_id: 'user-1' }])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('says ideas are unavailable, and records a failure, when the key is not set', async () => {
      functionEnv.ANTHROPIC_API_KEY = undefined
      const response = await call()
      expect(response.status).toBe(503)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(callArgs(recorded()[0], 'update')).toEqual([{ model: MODEL, succeeded: false, input_tokens: null, output_tokens: null }])
    })

    it('answers 502 and records a failure when the model cannot be reached', async () => {
      fetchMock.mockRejectedValueOnce(new Error('network down'))
      const response = await call()
      expect(response.status).toBe(502)
      expect((callArgs(recorded()[0], 'update') as [{ succeeded: boolean }])[0].succeeded).toBe(false)
    })

    it('answers 502 and records a failure when the model returns an error status', async () => {
      fetchMock.mockResolvedValueOnce(new Response('upstream says no', { status: 529 }))
      const response = await call()
      expect(response.status).toBe(502)
      expect(await response.text()).not.toContain('upstream says no')
      expect((callArgs(recorded()[0], 'update') as [{ succeeded: boolean }])[0].succeeded).toBe(false)
    })

    it('answers 502 when the model reply has nothing usable, and still records the tokens it used', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ content: [{ type: 'text', text: 'Sorry, no.' }], usage: { input_tokens: 5, output_tokens: 6 } })),
      )
      const response = await call()
      expect(response.status).toBe(502)
      expect(callArgs(recorded()[0], 'update')).toEqual([{ model: MODEL, succeeded: false, input_tokens: 5, output_tokens: 6 }])
    })

    it('answers 502 when the model reply has no text block at all', async () => {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'tool_use' }] })))
      expect((await call()).status).toBe(502)
    })

    it('returns the ideas and records the model and the tokens used on success', async () => {
      const response = await call()
      expect(response.status).toBe(200)
      expect(await bodyOf(response)).toEqual(config.successBody)
      expect(callArgs(recorded()[0], 'update')).toEqual([{ model: MODEL, succeeded: true, input_tokens: 11, output_tokens: 22 }])
    })

    config.extras?.({
      call,
      handler: () => handler,
      sentToModel: () => JSON.parse((fetchMock.mock.calls[0] as [string, { body: string }])[1].body),
      modelSays: (text) =>
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 2 } }))),
    })

    it('sends the key only to the model, and never back to the caller', async () => {
      const response = await call()
      expect(await response.text()).not.toContain('sk-test-secret')
      const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }]
      expect(url).toBe('https://api.anthropic.com/v1/messages')
      expect(init.headers['x-api-key']).toBe('sk-test-secret')
      expect(init.headers['anthropic-version']).toBe('2023-06-01')
      expect(JSON.parse(init.body).model).toBe(MODEL)
    })
  })

  return { fetchMock: () => fetchMock }
}

