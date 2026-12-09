import { expect, test } from '@playwright/test'
import { addStep, createGoal, finishStep, goTo, openApp, skipGuide } from './helpers'

test('finished steps show up in the history on the Recap page', async ({ page }) => {
  await openApp(page)
  await skipGuide(page)
  await createGoal(page, 'Practise piano')
  await addStep(page, 'Practise piano', 'Play one scale')
  await finishStep(page, 'Play one scale')

  await goTo(page, 'Recap')
  await expect(page.getByRole('heading', { name: 'Your history' })).toBeVisible()

  const cell = page.getByRole('button', { name: /: 1 step$/ })
  await expect(cell).toHaveCount(1)
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Play one scale').first()).toBeVisible()
  await expect(page.getByText('Steps finished by goal')).toBeVisible()
})

test('the weekly recap card shows on a non-Monday, stays dismissed that week, and returns next week', async ({ page }) => {
  // Wednesday June 10, 2026 (week starts Monday June 8).
  await page.clock.install({ time: new Date(2026, 5, 10, 9, 0) })
  await openApp(page)
  await skipGuide(page)
  await createGoal(page, 'Read daily')
  await addStep(page, 'Read daily', 'Read two pages')
  await finishStep(page, 'Read two pages')

  // Reload on Thursday June 11 (same week): recap card appears and can be dismissed.
  await page.clock.setSystemTime(new Date(2026, 5, 11, 9, 0))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your last 7 days' })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('heading', { name: 'Your last 7 days' })).toHaveCount(0)

  // Still hidden on Friday June 12 (same week).
  await page.clock.setSystemTime(new Date(2026, 5, 12, 9, 0))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your last 7 days' })).toHaveCount(0)

  // Reappears on Monday June 15 (new week, still within 7 days of June 10).
  await page.clock.setSystemTime(new Date(2026, 5, 15, 9, 0))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your last 7 days' })).toBeVisible()
})
