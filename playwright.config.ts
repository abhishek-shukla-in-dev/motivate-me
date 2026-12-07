import { defineConfig, devices } from '@playwright/test'

/*
 * End-to-end tests in a real browser.
 *
 * Two copies of the app run side by side:
 *   - "local-mode": no Supabase settings at all, so the app keeps everything in the browser.
 *     Nothing here ever touches a real database, whatever .env.local says (variables set in the
 *     process win over .env files in Vite).
 *   - "sign-in-gate": pointed at a made-up Supabase address. The tests answer its few sign-in
 *     requests themselves, so the sign-in screen and the way the app boots can be checked.
 */
const LOCAL_PORT = 4173
const GATE_PORT = 4174
const FAKE_SUPABASE_URL = 'http://127.0.0.1:54399'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'local-mode',
      testMatch: /local\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${LOCAL_PORT}` },
    },
    {
      name: 'sign-in-gate',
      testMatch: /gate\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${GATE_PORT}` },
    },
  ],
  webServer: [
    {
      command: `npx vite --port ${LOCAL_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${LOCAL_PORT}`,
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx vite --port ${GATE_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${GATE_PORT}`,
      env: { VITE_SUPABASE_URL: FAKE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: 'e2e-not-a-real-key' },
      reuseExistingServer: !process.env.CI,
    },
  ],
})
