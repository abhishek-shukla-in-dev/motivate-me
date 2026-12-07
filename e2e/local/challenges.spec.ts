import { expect, test } from '@playwright/test'
import { goTo, openApp, skipGuide } from './helpers'

test('a person joins a challenge and checks in once a day', async ({ page }) => {
  await openApp(page)
  await skipGuide(page)
  await goTo(page, 'Challenges')

  await page.getByRole('button', { name: 'Join challenge' }).first().click()
  await expect(page.getByRole('status').getByText(/Day 1 starts today/)).toBeVisible()

  await page.getByRole('button', { name: 'Check in for today' }).click()
  await page.getByLabel(/Check-in note/).fill('Felt good')
  await page.getByRole('button', { name: 'Check in', exact: true }).click()

  await expect(page.getByRole('button', { name: 'Checked in today' })).toBeDisabled()
  await expect(page.getByText(/1 check-ins/)).toBeVisible()
})
