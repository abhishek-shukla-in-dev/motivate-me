import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addStep, createGoal, finishStep, goTo, openApp, skipGuide } from './helpers'

/** Scans the page as it is now. Fails with the rule, the element and a link to the fix. */
async function expectNoViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const summary = results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    elements: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
  }))
  expect(summary).toEqual([])
}

test.describe('accessibility scans (WCAG 2.0 and 2.1, A and AA)', () => {
  test('the first-run guide', async ({ page }) => {
    await openApp(page)
    await expectNoViolations(page)
    await page.getByRole('button', { name: 'Move more' }).click()
    await expect(page.getByRole('heading', { name: 'Your first win is ready' })).toBeVisible()
    await expectNoViolations(page)
  })

  test('every page, with some content on it', async ({ page, context }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Learn to cook')
    await addStep(page, 'Learn to cook', 'Chop one onion')
    await page.getByLabel('Target date (optional)').fill('2099-01-01')
    await expectNoViolations(page)

    await finishStep(page, 'Chop one onion')
    await expectNoViolations(page)

    await goTo(page, 'Challenges')
    await page.getByRole('button', { name: 'Join challenge' }).first().click()
    await expect(page.getByRole('button', { name: 'Check in for today' })).toBeVisible()
    await expectNoViolations(page)
    await page.getByRole('button', { name: 'Check in for today' }).click()
    await expectNoViolations(page)

    await goTo(page, 'Recap')
    await expect(page.getByRole('heading', { name: 'Your history' })).toBeVisible()
    await page.getByRole('button', { name: /: 1 step$/ }).click()
    await expectNoViolations(page)

    await goTo(page, 'Wall')
    await expect(page.getByRole('heading', { name: 'The wall' })).toBeVisible()
    await page.getByRole('button', { name: /^Heart/ }).first().click()
    await expectNoViolations(page)

    await goTo(page, 'Favorites')
    await expectNoViolations(page)

    await goTo(page, 'Profile')
    await page.getByRole('list', { name: 'Boost themes' }).getByRole('button').first().click()
    await expectNoViolations(page)

    await page.getByRole('link', { name: 'Send Feedback' }).click()
    await expectNoViolations(page)

    await page.getByRole('link', { name: 'Help' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Help & Guide' })).toBeVisible()
    await expectNoViolations(page)

    const [aboutPage] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('footer').getByRole('link', { name: 'About' }).click(),
    ])
    await aboutPage.waitForLoadState()
    await expect(aboutPage.getByRole('heading', { level: 1, name: 'About Motivate Me' })).toBeVisible()
    await expectNoViolations(aboutPage)
    await aboutPage.close()

    const [privacyPage] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('footer').getByRole('link', { name: 'Privacy and data' }).click(),
    ])
    await privacyPage.waitForLoadState()
    await expect(privacyPage.getByRole('heading', { level: 1, name: 'Privacy and data' })).toBeVisible()
    await expectNoViolations(privacyPage)
  })

  test('goal lists with archived and completed goals', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'One')
    await createGoal(page, 'Two')
    await page.getByRole('button', { name: 'Archive goal: One' }).click()
    await page.getByRole('button', { name: 'Mark done: Two' }).click()
    await page.getByText('Archived goals (1)').click()
    await page.getByText('Completed goals (1)').click()
    await expectNoViolations(page)
  })

  test('the toast with an Undo button', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Paint the fence')
    await page.getByRole('button', { name: 'Mark done: Paint the fence' }).click()
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expectNoViolations(page)
  })
})
