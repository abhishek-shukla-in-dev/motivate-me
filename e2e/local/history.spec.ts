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
