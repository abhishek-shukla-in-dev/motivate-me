import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * A stand-in for the Supabase client, for tests. It records every call made on a
 * query and answers from a function the test supplies, so a test can check exactly
 * what the app asked for and how it handled the answer.
 */

export interface Reply {
  data?: unknown
  error?: { message: string; code?: string; context?: unknown } | null
  count?: number | null
}

/** One query, as the app built it. `calls` lists each chained method with its arguments, in order. */
export interface RecordedQuery {
  kind: 'from' | 'rpc' | 'invoke'
  /** Table name, RPC name or function name. */
  name: string
  /** Arguments of an RPC call, or the options of a function invoke. */
  args?: unknown
  calls: Array<[method: string, args: unknown[]]>
}

export type Responder = (query: RecordedQuery) => Reply | Promise<Reply>

export interface FakeSupabase {
  client: SupabaseClient
  queries: RecordedQuery[]
  /** The most recent query. Throws if none was made. */
  last(): RecordedQuery
}

/** Arguments of the first chained call with this method name, or undefined. */
export function callArgs(query: RecordedQuery, method: string): unknown[] | undefined {
  return query.calls.find(([name]) => name === method)?.[1]
}

/** True when the query chained this method with these exact arguments. */
export function hasCall(query: RecordedQuery, method: string, args: unknown[]): boolean {
  return query.calls.some(([name, a]) => name === method && JSON.stringify(a) === JSON.stringify(args))
}

/**
 * Answers a list query the way the real API does: it honors `.range(first, last)` and never
 * returns more than `cap` rows in one response, however many were asked for.
 */
export function pagedResponder(rows: Record<string, unknown>[], cap = 1000): (query: RecordedQuery) => Reply {
  return (query) => {
    const range = callArgs(query, 'range') as [number, number] | undefined
    const first = range ? range[0] : 0
    const last = range ? range[1] : first + cap - 1
    return { data: rows.slice(first, Math.min(last + 1, first + cap)) }
  }
}

export function createFakeSupabase(respond: Responder = () => ({ data: null })): FakeSupabase {
  const queries: RecordedQuery[] = []

  function chain(query: RecordedQuery): unknown {
    queries.push(query)
    const builder: unknown = new Proxy(
      {},
      {
        get(_target, property) {
          if (property === 'then') {
            return (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
              new Promise<Reply>((done) => done(respond(query))).then((reply) => {
                return { data: reply.data ?? null, error: reply.error ?? null, count: reply.count ?? null }
              }).then(resolve, reject)
          }
          return (...args: unknown[]) => {
            query.calls.push([String(property), args])
            return builder
          }
        },
      },
    )
    return builder
  }

  const client = {
    from: (table: string) => chain({ kind: 'from', name: table, calls: [] }),
    rpc: (name: string, args?: unknown) => chain({ kind: 'rpc', name, args, calls: [] }),
    functions: {
      invoke: (name: string, options?: unknown) => chain({ kind: 'invoke', name, args: options, calls: [] }),
    },
  } as unknown as SupabaseClient

  return {
    client,
    queries,
    last() {
      const query = queries[queries.length - 1]
      if (!query) throw new Error('No query was made')
      return query
    },
  }
}
