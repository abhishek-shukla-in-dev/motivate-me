import { expect, test } from '@playwright/test'
import { addStep, createGoal, goTo, openApp, skipGuide } from './helpers'

test('an unfinished step from yesterday can be moved to today or let go', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 5, 10, 9, 0) })
  await openApp(page)
  await skipGuide(page)
  await createGoal(page, 'Clear the desk')
  await addStep(page, 'Clear the desk', 'Sort the paper pile')
  await addStep(page, 'Clear the desk', 'Wipe the shelf')

  await page.clock.setSystemTime(new Date(2026, 5, 11, 9, 0))
  await page.reload()
  await goTo(page, 'Today')

  const carry = page.getByRole('region', { name: "From earlier" })
  await expect(carry).toBeVisible()

  await page.getByRole('button', { name: 'Move to today: Sort the paper pile' }).click()
  await expect(page.getByRole('button', { name: 'Mark done: Sort the paper pile' })).toBeVisible()

  await page.getByRole('button', { name: 'Let go: Wipe the shelf' }).click()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Wipe the shelf')).toBeVisible()
})
