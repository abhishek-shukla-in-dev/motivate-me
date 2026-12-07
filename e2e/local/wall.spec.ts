import { expect, test } from '@playwright/test'
import { goTo, openApp, skipGuide } from './helpers'

test('a person posts a note, reacts to it and reports it', async ({ page }) => {
  await openApp(page)
  await skipGuide(page)
  await goTo(page, 'Wall')

  await page.getByLabel('Your note').fill('You are doing better than you think.')
  await page.getByRole('button', { name: 'Post anonymously' }).click()
  await expect(page.getByText('You are doing better than you think.')).toBeVisible()

  const mine = page.getByRole('listitem').filter({ hasText: 'You are doing better than you think.' })
  const heart = mine.getByRole('button', { name: /^Heart, / })
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(heart).toHaveAccessibleName('Heart, 1')

  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')

  await mine.getByRole('button', { name: 'Report this note' }).click()
  await expect(mine.getByRole('button', { name: 'Report this note' })).toBeDisabled()
})
