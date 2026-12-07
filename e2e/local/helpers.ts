import { expect, type Page } from '@playwright/test'

/** Opens the app fresh: a new browser context has empty storage, so this is a first visit. */
export async function openApp(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}

export async function goTo(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
}

/** Skips the starting guide, so a test can set up its own goals. */
export async function skipGuide(page: Page) {
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByRole('heading', { name: 'Start with one small win' })).toHaveCount(0)
}

/** Creates a goal on the Goals page. */
export async function createGoal(page: Page, title: string) {
  await goTo(page, 'Goals')
  await page.getByLabel('Goal title').fill(title)
  await page.getByRole('button', { name: 'Create goal' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

/** Adds a tiny step for today to a goal, from that goal's card on the Goals page. */
export async function addStep(page: Page, goalTitle: string, text: string) {
  const card = page.locator('section', { has: page.getByRole('heading', { name: goalTitle }) })
  await card.getByLabel(/Tiny step, about/).fill(text)
  await card.getByRole('button', { name: 'Add for today' }).click()
  await expect(card.getByText(text)).toBeVisible()
}

/** Finishes a step on the Today page. */
export async function finishStep(page: Page, text: string) {
  await goTo(page, 'Today')
  await page.getByRole('button', { name: `Mark done: ${text}` }).click()
  await expect(page.getByText('Done', { exact: true })).toBeVisible()
}
