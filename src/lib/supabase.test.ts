import { afterEach, describe, expect, it, vi } from 'vitest'

describe('supabase client', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  async function load() {
    vi.resetModules()
    return import('./supabase')
  }

  it('runs in local mode when the project address and key are not set', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    const { isSupabaseConfigured, supabase } = await load()
    expect(isSupabaseConfigured).toBe(false)
    expect(supabase).toBeNull()
  })

  it('stays in local mode when only the address is set', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    const { isSupabaseConfigured, supabase } = await load()
    expect(isSupabaseConfigured).toBe(false)
    expect(supabase).toBeNull()
  })

  it('stays in local mode when only the key is set', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    const { isSupabaseConfigured } = await load()
    expect(isSupabaseConfigured).toBe(false)
  })

  it('uses Supabase when both are set', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    const { isSupabaseConfigured, supabase } = await load()
    expect(isSupabaseConfigured).toBe(true)
    expect(supabase).not.toBeNull()
  })
})
