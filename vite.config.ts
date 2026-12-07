import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/functions/**/*.test.ts'],
    // Edge Functions import supabase-js from npm:. Tests swap in a fake.
    alias: {
      'npm:@supabase/supabase-js@2': fileURLToPath(new URL('./src/test/fakeSupabaseJs.ts', import.meta.url)),
    },
    // Tests always run in local mode, even when .env.local points at Supabase.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    coverage: {
      provider: 'v8',
      // Files no test imports still count, as 0%.
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/test/**', 'src/main.tsx'],
      reporter: ['text-summary', 'json-summary'],
      // A floor, not a goal. Raise it as coverage rises; never lower it.
      thresholds: { lines: 87, statements: 85, branches: 80, functions: 85 },
    },
  },
})
