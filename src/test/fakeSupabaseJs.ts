import { createFakeSupabase, type RecordedQuery, type Reply } from './fakeSupabase'

/*
 * A stand-in for `npm:@supabase/supabase-js@2`, used only when testing the Edge Functions.
 * The test config points that import here. A test sets `backend` up, then calls the
 * function's handler. Two kinds of client are told apart by their key: the caller's
 * (anon key, acts as the signed-in person) and the admin's (service role key).
 */

export const ANON_KEY = 'test-anon-key'
export const SERVICE_KEY = 'test-service-role-key'

type Responder = (query: RecordedQuery) => Reply | Promise<Reply>

interface AuthResult {
  user?: unknown
  error?: { message: string } | null
}

interface CreatedClient {
  role: 'caller' | 'admin'
  queries: RecordedQuery[]
  options: { global?: { headers?: Record<string, string> } } | undefined
}

const nothing: Responder = () => ({ data: null })

export const backend = {
  /** Who `auth.getUser()` returns for the caller. Null means signed out. */
  user: null as { id: string; email?: string } | null,
  callerRespond: nothing as Responder,
  adminRespond: nothing as Responder,
  /** Overrides for the admin auth calls: getUserById, updateUserById, deleteUser. */
  authResult: {} as Record<string, AuthResult>,
  authCalls: [] as Array<{ method: string; args: unknown[] }>,
  clients: [] as CreatedClient[],

  reset() {
    this.user = null
    this.callerRespond = nothing
    this.adminRespond = nothing
    this.authResult = {}
    this.authCalls = []
    this.clients = []
  },

  /** Every query made with a client of this role, in order. */
  queries(role: 'caller' | 'admin'): RecordedQuery[] {
    return this.clients.filter((c) => c.role === role).flatMap((c) => c.queries)
  },
}

export function createClient(_url: string, key: string, options?: CreatedClient['options']) {
  const role: 'caller' | 'admin' = key === SERVICE_KEY ? 'admin' : 'caller'
  const fake = createFakeSupabase((query) => (role === 'admin' ? backend.adminRespond(query) : backend.callerRespond(query)))
  backend.clients.push({ role, queries: fake.queries, options })

  const client = fake.client as unknown as Record<string, unknown>
  if (role === 'caller') {
    client.auth = {
      async getUser() {
        if (!backend.user) return { data: { user: null }, error: { message: 'Not signed in' } }
        return { data: { user: backend.user }, error: null }
      },
    }
  } else {
    const result = (method: string, args: unknown[], fallbackUser?: unknown) => {
      backend.authCalls.push({ method, args })
      const override = backend.authResult[method]
      if (override) return { data: { user: 'user' in override ? override.user : fallbackUser }, error: override.error ?? null }
      return { data: { user: fallbackUser }, error: null }
    }
    client.auth = {
      admin: {
        async getUserById(id: string) {
          return result('getUserById', [id], { id, email: 'target@example.com', created_at: '2026-01-01T00:00:00Z' })
        },
        async updateUserById(id: string, attributes: unknown) {
          return result('updateUserById', [id, attributes])
        },
        async deleteUser(id: string) {
          return result('deleteUser', [id])
        },
      },
    }
  }
  return client
}
