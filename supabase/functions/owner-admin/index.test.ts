import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { callArgs, hasCall, type RecordedQuery } from '../../../src/test/fakeSupabase'
import { ANON_KEY, backend, SERVICE_KEY } from '../../../src/test/fakeSupabaseJs'
import { bodyOf, functionEnv, loadHandler, request, type Handler } from '../../../src/test/loadFunction'

const OWNER = '11111111-1111-4111-8111-111111111111'
const TARGET = '22222222-2222-4222-8222-222222222222'

let handler: Handler

function rpcCalls(name: string) {
  return backend.queries('caller').filter((q) => q.kind === 'rpc' && q.name === name)
}

function isRpc(query: RecordedQuery, name: string) {
  return query.kind === 'rpc' && query.name === name
}

/** The signed-in owner acting on TARGET, who is an ordinary account. */
function arrange() {
  backend.reset()
  backend.user = { id: OWNER }
  backend.callerRespond = (q) => {
    if (isRpc(q, 'is_owner')) return { data: true }
    if (isRpc(q, 'owner_hide_account_notes')) return { data: 2 }
    if (isRpc(q, 'owner_restore_account_notes')) return { data: 3 }
    return { data: null }
  }
  backend.adminRespond = (q) => (q.name === 'app_owners' ? { data: null } : { data: [] })
}

const act = (action: unknown, userId: unknown = TARGET) => handler(request({ action, userId }))

beforeAll(async () => {
  functionEnv.SUPABASE_URL = 'http://localhost:54321'
  functionEnv.SUPABASE_ANON_KEY = ANON_KEY
  functionEnv.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY
  handler = await loadHandler(() => import('./index.ts'))
})

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  arrange()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('owner-admin: who may call it', () => {
  it('answers a preflight request with the CORS headers', async () => {
    const response = await handler(request(null, { method: 'OPTIONS' }))
    expect(response.status).toBe(200)
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST')
    expect(await response.text()).toBe('')
  })

  it('refuses anything but POST', async () => {
    const response = await handler(request(null, { method: 'GET' }))
    expect(response.status).toBe(405)
  })

  it('refuses a caller who is not signed in', async () => {
    backend.user = null
    const response = await act('block')
    expect(response.status).toBe(401)
    expect(backend.authCalls).toEqual([])
  })

  it('acts as the caller, using the token the caller sent', async () => {
    await act('block')
    const caller = backend.clients.find((c) => c.role === 'caller')
    expect(caller?.options?.global?.headers?.Authorization).toBe('Bearer caller-token')
  })

  it('refuses a signed-in caller who is not the owner, and changes nothing', async () => {
    backend.callerRespond = (q) => (isRpc(q, 'is_owner') ? { data: false } : { data: null })
    const response = await act('delete')
    expect(response.status).toBe(403)
    expect(backend.authCalls).toEqual([])
    expect(rpcCalls('owner_log_action')).toHaveLength(0)
  })

  it('refuses when the owner check itself fails', async () => {
    backend.callerRespond = (q) => (isRpc(q, 'is_owner') ? { error: { message: 'db down' } } : { data: null })
    const response = await act('delete')
    expect(response.status).toBe(500)
    expect(backend.authCalls).toEqual([])
  })
})

describe('owner-admin: what it will not do', () => {
  it('rejects a body that is not JSON', async () => {
    const response = await handler(request(null, { rawBody: 'not json' }))
    expect(response.status).toBe(400)
    expect((await bodyOf(response)).error).toBe('Send an action and an account.')
  })

  it('rejects an unknown action', async () => {
    const response = await act('promote')
    expect(response.status).toBe(400)
    expect((await bodyOf(response)).error).toBe('Unknown action.')
    expect(backend.authCalls).toEqual([])
  })

  it('rejects a missing or malformed account id', async () => {
    for (const bad of [undefined, 42, 'not-a-uuid', "11111111-1111-4111-8111-111111111111'; drop table"]) {
      const response = await handler(request({ action: 'block', userId: bad }))
      expect(response.status).toBe(400)
      expect((await bodyOf(response)).error).toBe('Choose an account first.')
    }
    expect(backend.authCalls).toEqual([])
  })

  it('will not act on the caller\'s own account', async () => {
    const response = await act('delete', OWNER)
    expect(response.status).toBe(400)
    expect((await bodyOf(response)).error).toBe('You cannot change your own account here.')
    expect(backend.authCalls).toEqual([])
  })

  it('will not act on another owner', async () => {
    backend.adminRespond = (q) => (q.name === 'app_owners' ? { data: { user_id: TARGET } } : { data: [] })
    const response = await act('block')
    expect(response.status).toBe(400)
    expect((await bodyOf(response)).error).toBe('Owner accounts cannot be changed here.')
    expect(backend.authCalls).toEqual([])
  })

  it('stops if it cannot tell whether the target is an owner', async () => {
    backend.adminRespond = (q) => (q.name === 'app_owners' ? { error: { message: 'lookup failed' } } : { data: [] })
    const response = await act('block')
    expect(response.status).toBe(500)
    expect(backend.authCalls).toEqual([])
  })

  it('says so when the account no longer exists', async () => {
    backend.authResult.getUserById = { user: null }
    const response = await act('block')
    expect(response.status).toBe(404)
    expect(backend.authCalls.map((c) => c.method)).toEqual(['getUserById'])
  })

  it('looks the target up with the service role, never with the caller', async () => {
    await act('block')
    const owners = backend.queries('admin').find((q) => q.name === 'app_owners')
    expect(owners && hasCall(owners, 'eq', ['user_id', TARGET])).toBe(true)
    expect(backend.queries('caller').some((q) => q.name === 'app_owners')).toBe(false)
  })
})

describe('owner-admin: block', () => {
  it('bans the account, hides its notes and writes the audit log', async () => {
    const response = await act('block')
    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: true, notesHidden: 2 })

    expect(backend.authCalls).toContainEqual({ method: 'updateUserById', args: [TARGET, { ban_duration: '876000h' }] })
    expect(rpcCalls('owner_hide_account_notes')[0].args).toEqual({ p_user_id: TARGET })
    expect(rpcCalls('owner_log_action')[0].args).toEqual({ p_action: 'block', p_target: TARGET, p_detail: { notes_hidden: 2 } })
  })

  it('still blocks when hiding the notes fails, and reports no notes hidden', async () => {
    backend.callerRespond = (q) => {
      if (isRpc(q, 'is_owner')) return { data: true }
      if (isRpc(q, 'owner_hide_account_notes')) return { error: { message: 'cannot hide' } }
      return { data: null }
    }
    const response = await act('block')
    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: true, notesHidden: 0 })
    expect(rpcCalls('owner_log_action')[0].args).toMatchObject({ p_detail: { notes_hidden: 0 } })
  })

  it('does nothing else when the ban fails', async () => {
    backend.authResult.updateUserById = { error: { message: 'auth down' } }
    const response = await act('block')
    expect(response.status).toBe(500)
    expect((await bodyOf(response)).error).toBe('Could not block that account. Try again.')
    expect(rpcCalls('owner_hide_account_notes')).toHaveLength(0)
    expect(rpcCalls('owner_log_action')).toHaveLength(0)
  })
})

describe('owner-admin: unblock', () => {
  it('lifts the ban, restores the notes the block hid and writes the audit log', async () => {
    const response = await act('unblock')
    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: true, notesShown: 3 })
    expect(backend.authCalls).toContainEqual({ method: 'updateUserById', args: [TARGET, { ban_duration: 'none' }] })
    expect(rpcCalls('owner_restore_account_notes')[0].args).toEqual({ p_user_id: TARGET })
    expect(rpcCalls('owner_log_action')[0].args).toEqual({ p_action: 'unblock', p_target: TARGET, p_detail: { notes_shown: 3 } })
  })

  it('still unblocks when restoring the notes fails', async () => {
    backend.callerRespond = (q) => {
      if (isRpc(q, 'is_owner')) return { data: true }
      if (isRpc(q, 'owner_restore_account_notes')) return { error: { message: 'cannot restore' } }
      return { data: null }
    }
    const response = await act('unblock')
    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: true, notesShown: 0 })
  })

  it('does nothing else when lifting the ban fails', async () => {
    backend.authResult.updateUserById = { error: { message: 'auth down' } }
    const response = await act('unblock')
    expect(response.status).toBe(500)
    expect(rpcCalls('owner_restore_account_notes')).toHaveLength(0)
    expect(rpcCalls('owner_log_action')).toHaveLength(0)
  })
})

describe('owner-admin: delete', () => {
  it('deletes the account and writes the audit log', async () => {
    const response = await act('delete')
    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: true })
    expect(backend.authCalls).toContainEqual({ method: 'deleteUser', args: [TARGET] })
    expect(rpcCalls('owner_log_action')[0].args).toMatchObject({ p_action: 'delete', p_target: TARGET })
  })

  it('reports a failure without writing an audit entry for something that did not happen', async () => {
    backend.authResult.deleteUser = { error: { message: 'cannot delete' } }
    const response = await act('delete')
    expect(response.status).toBe(500)
    expect((await bodyOf(response)).error).toBe('Could not delete that account. Try again.')
    expect(rpcCalls('owner_log_action')).toHaveLength(0)
  })
})

describe('owner-admin: export', () => {
  const EXPECTED_TABLES = [
    ['profiles', 'id'],
    ['goals', 'user_id'],
    ['tiny_steps', 'user_id'],
    ['repeating_steps', 'user_id'],
    ['daily_boost_state', 'user_id'],
    ['boost_favorites', 'user_id'],
    ['challenge_enrollments', 'user_id'],
    ['challenge_checkins', 'user_id'],
    ['badges', 'user_id'],
    ['cheer_notes', 'user_id'],
    ['cheer_note_reports', 'user_id'],
    ['note_reactions', 'user_id'],
    ['buddy_invites', 'user_id'],
    ['buddy_cheers', 'sender_id'],
    ['notifications', 'user_id'],
    ['analytics_events', 'user_id'],
    ['ai_requests', 'user_id'],
    ['feedback', 'user_id'],
  ]

  it('reads exactly the tables that hold the account\'s own data, filtered to that account', async () => {
    backend.adminRespond = (q) => (q.name === 'goals' ? { data: [{ id: 'g1', title: 'Write' }] } : q.name === 'app_owners' ? { data: null } : { data: [] })
    const response = await act('export')
    expect(response.status).toBe(200)
    const body = await bodyOf(response)

    const exported = backend
      .queries('admin')
      .filter((q) => q.kind === 'from' && q.name !== 'app_owners' && q.name !== 'buddy_pairs')
    expect(exported.map((q) => [q.name, callArgs(q, 'eq')?.[0]])).toEqual(EXPECTED_TABLES)
    for (const query of exported) expect(hasCall(query, 'eq', [callArgs(query, 'eq')?.[0], TARGET])).toBe(true)

    const pairQuery = backend.queries('admin').find((q) => q.kind === 'from' && q.name === 'buddy_pairs')
    expect(pairQuery).toBeDefined()
    expect(callArgs(pairQuery!, 'or')).toEqual([`user_a.eq.${TARGET},user_b.eq.${TARGET}`])

    expect(Object.keys(body.tables as object)).toEqual([...EXPECTED_TABLES.map(([table]) => table), 'buddy_pairs'])
    expect((body.tables as Record<string, unknown[]>).goals).toEqual([{ id: 'g1', title: 'Write' }])
    expect(body.account).toEqual({ id: TARGET, email: 'target@example.com', createdAt: '2026-01-01T00:00:00Z' })
    expect(Number.isNaN(Date.parse(String(body.exportedAt)))).toBe(false)
    expect(rpcCalls('owner_log_action')[0].args).toMatchObject({ p_action: 'export' })
  })

  it('gives an empty list for a table with no rows', async () => {
    backend.adminRespond = (q) => (q.name === 'app_owners' ? { data: null } : { data: null })
    const body = await bodyOf(await act('export'))
    expect((body.tables as Record<string, unknown[]>).badges).toEqual([])
  })

  it('exports no email when the account has none', async () => {
    backend.authResult.getUserById = { user: { id: TARGET, created_at: '2026-01-01T00:00:00Z' } }
    const body = await bodyOf(await act('export'))
    expect((body.account as { email: unknown }).email).toBeNull()
  })

  it('fails the whole export if any table cannot be read, and writes no audit entry', async () => {
    backend.adminRespond = (q) => (q.name === 'badges' ? { error: { message: 'read failed' } } : q.name === 'app_owners' ? { data: null } : { data: [] })
    const response = await act('export')
    expect(response.status).toBe(500)
    expect((await bodyOf(response)).error).toBe('Could not export that account. Try again.')
    expect(rpcCalls('owner_log_action')).toHaveLength(0)
  })
})

describe('owner-admin: audit trail', () => {
  it('does not fail the action when the audit write fails', async () => {
    backend.callerRespond = (q) => {
      if (isRpc(q, 'is_owner')) return { data: true }
      if (isRpc(q, 'owner_log_action')) return { error: { message: 'audit down' } }
      return { data: null }
    }
    const response = await act('delete')
    expect(response.status).toBe(200)
  })
})
