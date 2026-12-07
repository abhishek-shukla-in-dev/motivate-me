import { createClient } from '@supabase/supabase-js'
import { afterAll, describe } from 'vitest'
import { describeRepoContract } from '../test/repoContract'
import { createSupabaseRepo } from './supabaseRepo'

/*
 * Runs the shared repo contract against a real local Supabase. It is skipped unless the
 * three SUPABASE_TEST_* variables are set, which the database CI job does after starting
 * the local stack. It creates one throwaway user and deletes it afterwards.
 */

declare const process: { env: Record<string, string | undefined> }

const url = process.env.SUPABASE_TEST_URL
const anonKey = process.env.SUPABASE_TEST_ANON_KEY
const serviceKey = process.env.SUPABASE_TEST_SERVICE_KEY
const enabled = Boolean(url && anonKey && serviceKey)

describe.skipIf(!enabled)('supabaseRepo against a real database', () => {
  const noSession = { persistSession: false, autoRefreshToken: false }
  const admin = createClient(url ?? 'http://localhost', serviceKey ?? 'unset', { auth: noSession })
  let userId: string | null = null

  afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  describeRepoContract('supabase', async () => {
    const email = `contract-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`
    const password = `pw-${Math.random().toString(36).slice(2)}-Aa1!`

    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (created.error || !created.data.user) throw new Error(`Could not create the test user: ${created.error?.message}`)
    userId = created.data.user.id

    const client = createClient(url ?? 'http://localhost', anonKey ?? 'unset', { auth: noSession })
    const signedIn = await client.auth.signInWithPassword({ email, password })
    if (signedIn.error) throw new Error(`Could not sign the test user in: ${signedIn.error.message}`)

    return createSupabaseRepo(client, userId)
  })
})
