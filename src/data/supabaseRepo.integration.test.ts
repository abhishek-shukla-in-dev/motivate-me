import { createClient } from '@supabase/supabase-js'
import { afterAll, describe, expect, it } from 'vitest'
import { describeRepoContract } from '../test/repoContract'
import type { Repo } from './repo'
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
  let repo: Repo | null = null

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

    repo = createSupabaseRepo(client, userId)
    return repo
  })

  it('lists every step even when there are more than one response can hold', async () => {
    if (!repo || !userId) throw new Error('The contract did not set up a user')
    const goal = await repo.createGoal('Volume goal')
    const rows = Array.from({ length: 1200 }, (_, i) => ({
      user_id: userId,
      goal_id: goal.id,
      text: `Volume step ${i}`,
      scheduled_for: '2026-01-01',
    }))
    for (let i = 0; i < rows.length; i += 400) {
      const { error } = await admin.from('tiny_steps').insert(rows.slice(i, i + 400))
      if (error) throw new Error(error.message)
    }
    const steps = (await repo.listSteps()).filter((s) => s.text.startsWith('Volume step '))
    expect(steps).toHaveLength(1200)
    expect(new Set(steps.map((s) => s.id)).size).toBe(1200)
  }, 60_000)
})
