import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const FAKE_SUPABASE = 'http://127.0.0.1:54399'

/** Every request to the made-up Supabase address is answered here. Nothing leaves the machine. */
async function stubSupabase(page: Page, onRequest?: (url: URL, method: string) => void) {
  await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
    const request = route.request()
    onRequest?.(new URL(request.url()), request.method())
    if (new URL(request.url()).pathname === '/auth/v1/authorize') {
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stub Google</h1>' })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
}

test.describe('signed-out visitor', () => {
  test('sees the Google-only sign-in screen, not the app, on every private page', async ({ page }) => {
    await stubSupabase(page)
    for (const path of ['/', '/goals', '/recap', '/wall', '/profile', '/owner', '/nowhere']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: 'Motivate Me' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Sign In with Google' })).toBeVisible()
      await expect(page.getByLabel('Email')).toHaveCount(0)
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    }
  })

  test('has no accessibility violations on the sign-in screen', async ({ page }) => {
    await stubSupabase(page)
    await page.goto('/')
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations.map((v) => v.id)).toEqual([])
  })

  test('can read About, Help, and Privacy and data without signing in', async ({ page }) => {
    await stubSupabase(page)
    await page.goto('/about')
    await expect(page.getByRole('heading', { level: 1, name: 'About Motivate Me' })).toBeVisible()
    await page.goto('/help')
    await expect(page.getByRole('heading', { level: 1, name: 'Help & Guide' })).toBeVisible()
    await page.goto('/privacy')
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy and data' })).toBeVisible()
  })

  test('is sent to Google with an account chooser', async ({ page }) => {
    const seen: URL[] = []
    await stubSupabase(page, (url) => seen.push(url))
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign In with Google' }).click()

    await expect(page.getByRole('heading', { name: 'Stub Google' })).toBeVisible()
    const authorize = seen.find((url) => url.pathname === '/auth/v1/authorize')
    expect(authorize?.searchParams.get('provider')).toBe('google')
    expect(authorize?.searchParams.get('prompt')).toBe('select_account')
  })
})
