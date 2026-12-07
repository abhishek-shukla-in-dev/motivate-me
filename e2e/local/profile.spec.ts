import { expect, test } from '@playwright/test'
import { goTo, openApp, skipGuide } from './helpers'

test.describe('profile', () => {
  test('boost themes are limited to three and are remembered', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await goTo(page, 'Profile')

    const themes = page.getByRole('list', { name: 'Boost themes' }).getByRole('button')
    await expect(themes.first()).toBeVisible()
    const count = await themes.count()
    expect(count).toBeGreaterThan(3)

    for (let i = 0; i < 3; i++) await themes.nth(i).click()
    await expect(page.locator('ul[aria-label="Boost themes"] button[aria-pressed="true"]')).toHaveCount(3)
    await expect(page.locator('ul[aria-label="Boost themes"] button:disabled')).toHaveCount(count - 3)

    await page.reload()
    await expect(page.locator('ul[aria-label="Boost themes"] button[aria-pressed="true"]')).toHaveCount(3)

    await page.locator('ul[aria-label="Boost themes"] button[aria-pressed="true"]').first().click()
    await expect(page.locator('ul[aria-label="Boost themes"] button:disabled')).toHaveCount(0)
  })

  test('the display name can be changed', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await goTo(page, 'Profile')
    await page.getByLabel('Display name').fill('Sam')
    await page.getByRole('button', { name: 'Save name' }).click()
    await page.reload()
    await expect(page.getByLabel('Display name')).toHaveValue('Sam')
  })

  test('the privacy page opens from the footer', async ({ page }) => {
    await openApp(page)
    await page.getByRole('link', { name: 'Privacy and data' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy and data' })).toBeVisible()
  })
})
