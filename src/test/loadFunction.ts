import { vi } from 'vitest'

/*
 * Loads a Supabase Edge Function in the test runner. A function calls `Deno.serve(handler)`
 * as it loads, so this stubs `Deno` to capture that handler and read settings from a map the
 * test can change. The function's `npm:@supabase/supabase-js@2` import is pointed at
 * `fakeSupabaseJs` by the test config.
 */

export type Handler = (request: Request) => Promise<Response>

export const functionEnv: Record<string, string | undefined> = {}

export async function loadHandler(load: () => Promise<unknown>): Promise<Handler> {
  let captured: Handler | null = null
  vi.stubGlobal('Deno', {
    env: { get: (name: string) => functionEnv[name] },
    serve: (handler: Handler) => {
      captured = handler
    },
  })
  await load()
  if (!captured) throw new Error('The function did not call Deno.serve')
  return captured
}

export function request(body: unknown, init: { method?: string; auth?: string | null; rawBody?: string } = {}): Request {
  const method = init.method ?? 'POST'
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (init.auth !== null) headers.Authorization = init.auth ?? 'Bearer caller-token'
  return new Request('http://localhost/functions/v1/test', {
    method,
    headers,
    ...(method === 'POST' || method === 'PUT' ? { body: init.rawBody ?? JSON.stringify(body) } : {}),
  })
}

export async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>
}
