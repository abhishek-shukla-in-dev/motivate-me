// Owner-only account actions: block, unblock, delete, export.
//
// These need the auth admin API, so they run here with the service role key.
// Every step first proves the caller is the app owner, using the caller's own
// token. Owner accounts and the owner's own account are never changed here.
// Each action is written to the audit log through the database, as the owner.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  // The request needs the owner's sign-in token, so any origin is fine.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** About 100 years. Unblocking sets it back to 'none'. */
const BLOCK_FOR = '876000h'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACTIONS = ['block', 'unblock', 'delete', 'export'] as const
type Action = (typeof ACTIONS)[number]

/** Tables that hold a user's own data. Export reads these, and nothing else. */
const EXPORT_TABLES: Array<{ table: string; column: string }> = [
  { table: 'profiles', column: 'id' },
  { table: 'goals', column: 'user_id' },
  { table: 'tiny_steps', column: 'user_id' },
  { table: 'repeating_steps', column: 'user_id' },
  { table: 'daily_boost_state', column: 'user_id' },
  { table: 'boost_favorites', column: 'user_id' },
  { table: 'challenge_enrollments', column: 'user_id' },
  { table: 'challenge_checkins', column: 'user_id' },
  { table: 'badges', column: 'user_id' },
  { table: 'cheer_notes', column: 'user_id' },
  { table: 'cheer_note_reports', column: 'user_id' },
  { table: 'note_reactions', column: 'user_id' },
  { table: 'buddy_invites', column: 'user_id' },
  { table: 'buddy_cheers', column: 'sender_id' },
  { table: 'notifications', column: 'user_id' },
  { table: 'analytics_events', column: 'user_id' },
  { table: 'ai_requests', column: 'user_id' },
  { table: 'feedback', column: 'user_id' },
]

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const noSession = { persistSession: false, autoRefreshToken: false }

  // Act as the caller, so the owner checks in the database apply.
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: noSession,
  })
  const { data: userData, error: userError } = await caller.auth.getUser()
  if (userError || !userData.user) return json({ error: 'Sign in first.' }, 401)

  const { data: isOwner, error: ownerError } = await caller.rpc('is_owner')
  if (ownerError) {
    console.error('owner check failed', ownerError.message)
    return json({ error: 'Could not check your access. Try again.' }, 500)
  }
  if (isOwner !== true) return json({ error: 'Only the app owner can do this.' }, 403)

  let body: { action?: unknown; userId?: unknown } | null = null
  try {
    body = (await req.json()) as typeof body
  } catch {
    return json({ error: 'Send an action and an account.' }, 400)
  }
  const action = body?.action as Action
  if (!ACTIONS.includes(action)) return json({ error: 'Unknown action.' }, 400)
  if (typeof body?.userId !== 'string' || !UUID.test(body.userId)) {
    return json({ error: 'Choose an account first.' }, 400)
  }
  const userId = body.userId
  if (userId === userData.user.id) {
    return json({ error: 'You cannot change your own account here.' }, 400)
  }

  const admin = createClient(url, serviceKey, { auth: noSession })

  const { data: ownerRow, error: lookupError } = await admin
    .from('app_owners')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (lookupError) {
    console.error('owner lookup failed', lookupError.message)
    return json({ error: 'Something went wrong. Try again.' }, 500)
  }
  if (ownerRow) return json({ error: 'Owner accounts cannot be changed here.' }, 400)

  const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId)
  if (targetError || !target.user) return json({ error: 'That account no longer exists.' }, 404)

  const audit = async (name: string, detail: Record<string, unknown> = {}) => {
    const { error } = await caller.rpc('owner_log_action', {
      p_action: name,
      p_target: userId,
      p_detail: detail,
    })
    if (error) console.error('audit write failed', name, error.message)
  }

  switch (action) {
    case 'block': {
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: BLOCK_FOR })
      if (error) {
        console.error('block failed', error.message)
        return json({ error: 'Could not block that account. Try again.' }, 500)
      }
      // The ban stops new sign-ins and token refreshes. A token already in use keeps working
      // until it expires (up to an hour, jwt_expiry in config). Ending it sooner would need
      // the user's own token, which this function does not have.
      // Their wall notes come down with the block.
      const { data: hidden, error: hideError } = await caller.rpc('owner_hide_account_notes', {
        p_user_id: userId,
      })
      if (hideError) console.error('hiding notes failed', hideError.message)
      await audit('block', { notes_hidden: Number(hidden ?? 0) })
      return json({ ok: true, notesHidden: Number(hidden ?? 0) })
    }

    case 'unblock': {
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: 'none' })
      if (error) {
        console.error('unblock failed', error.message)
        return json({ error: 'Could not unblock that account. Try again.' }, 500)
      }
      // The notes the block hid come back. Notes a moderator hid stay hidden.
      const { data: shown, error: showError } = await caller.rpc('owner_restore_account_notes', {
        p_user_id: userId,
      })
      if (showError) console.error('restoring notes failed', showError.message)
      await audit('unblock', { notes_shown: Number(shown ?? 0) })
      return json({ ok: true, notesShown: Number(shown ?? 0) })
    }

    case 'delete': {
      // Child rows cascade from auth.users.
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) {
        console.error('delete failed', error.message)
        return json({ error: 'Could not delete that account. Try again.' }, 500)
      }
      await audit('delete')
      return json({ ok: true })
    }

    case 'export': {
      const [reads, pairRead] = await Promise.all([
        Promise.all(
          EXPORT_TABLES.map(({ table, column }) => admin.from(table).select('*').eq(column, userId)),
        ),
        admin.from('buddy_pairs').select('*').or(`user_a.eq.${userId},user_b.eq.${userId}`),
      ])
      const tables: Record<string, unknown[]> = {}
      for (let i = 0; i < EXPORT_TABLES.length; i++) {
        const { data, error } = reads[i]
        if (error) {
          console.error('export read failed', EXPORT_TABLES[i].table, error.message)
          return json({ error: 'Could not export that account. Try again.' }, 500)
        }
        tables[EXPORT_TABLES[i].table] = data ?? []
      }
      if (pairRead.error) {
        console.error('export read failed', 'buddy_pairs', pairRead.error.message)
        return json({ error: 'Could not export that account. Try again.' }, 500)
      }
      tables.buddy_pairs = pairRead.data ?? []
      await audit('export')
      return json({
        exportedAt: new Date().toISOString(),
        account: {
          id: userId,
          email: target.user.email ?? null,
          createdAt: target.user.created_at,
        },
        tables,
      })
    }
  }
})
