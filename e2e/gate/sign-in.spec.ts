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
  test('sees the sign-in screen, not the app, on every private page', async ({ page }) => {
    await stubSupabase(page)
    for (const path of ['/', '/goals', '/recap', '/wall', '/profile', '/owner', '/nowhere']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: 'Motivate Me' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    }
  })

  test('has no accessibility violations on the sign-in screen, open or closed', async ({ page }) => {
    await stubSupabase(page)
    await page.goto('/')
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations.map((v) => v.id)).toEqual([])
    await page.getByText('Admin sign-in with an email link').click()
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations.map((v) => v.id)).toEqual([])
  })

  test('can read the privacy notice without signing in', async ({ page }) => {
    await stubSupabase(page)
    await page.goto('/privacy')
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy and data' })).toBeVisible()
  })

  test('is sent to Google with an account chooser', async ({ page }) => {
    const seen: URL[] = []
    await stubSupabase(page, (url) => seen.push(url))
    await page.goto('/')
    await page.getByRole('button', { name: 'Continue with Google' }).click()

    await expect(page.getByRole('heading', { name: 'Stub Google' })).toBeVisible()
    const authorize = seen.find((url) => url.pathname === '/auth/v1/authorize')
    expect(authorize?.searchParams.get('provider')).toBe('google')
    expect(authorize?.searchParams.get('prompt')).toBe('select_account')
  })

  test('is told to check their email after asking for a sign-in link', async ({ page }) => {
    let otpRequests = 0
    await stubSupabase(page, (url, method) => {
      if (url.pathname === '/auth/v1/otp' && method === 'POST') otpRequests += 1
    })
    await page.goto('/')
    await page.getByText('Admin sign-in with an email link').click()
    await page.getByLabel('Email').fill('admin@example.com')
    await page.getByRole('button', { name: 'Send sign-in link' }).click()

    await expect(page.getByText(/Check your email for a sign-in link/)).toBeVisible()
    expect(otpRequests).toBe(1)
  })

  test('sees a plain message when the sign-in link is refused', async ({ page }) => {
    await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
      if (new URL(route.request().url()).pathname === '/auth/v1/otp') {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'otp_disabled', msg: 'Signups not allowed for otp' }),
        })
        return
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    })
    await page.goto('/')
    await page.getByText('Admin sign-in with an email link').click()
    await page.getByLabel('Email').fill('someone@example.com')
    await page.getByRole('button', { name: 'Send sign-in link' }).click()

    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByText(/Check your email/)).toHaveCount(0)
  })
})
