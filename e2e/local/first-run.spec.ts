import { expect, test } from '@playwright/test'
import { goTo, openApp } from './helpers'

test.describe('first visit', () => {
  test('a new person picks a starter, finishes the first step and earns a badge', async ({ page }) => {
    await openApp(page)

    await expect(page.getByRole('heading', { name: 'Start with one small win' })).toBeVisible()
    await page.getByRole('button', { name: 'Read more' }).click()

    await expect(page.getByRole('heading', { name: 'Your first win is ready' })).toBeVisible()
    await expect(page.getByText('Read one page of anything').first()).toBeVisible()

    await page.getByRole('button', { name: 'Mark done: Read one page of anything' }).click()

    await expect(page.getByRole('status').getByText('You earned First Step!')).toBeVisible()
    await expect(page.getByRole('heading', { name: "You're underway" })).toBeVisible()
    await expect(page.getByRole('link', { name: 'join a challenge' })).toBeVisible()
    await expect(page.getByText('1/1 steps done today')).toBeVisible()
    await expect(page.getByText('1 day in a row')).toBeVisible()

    await goTo(page, 'Profile')
    await expect(page.getByText('First Step', { exact: true })).toBeVisible()
    await expect(page.getByText('Level 1')).toBeVisible()
  })

  test('skipping the guide leaves an empty Today page and the way back to starter ideas', async ({ page }) => {
    await openApp(page)
    await page.getByRole('button', { name: 'Skip for now' }).click()

    await expect(page.getByRole('heading', { name: 'Start with one small win' })).toHaveCount(0)
    await expect(page.getByText('No steps yet. Add one below to get started.')).toBeVisible()
    await page.getByRole('button', { name: '+ Starter ideas' }).click()
    await expect(page.getByRole('heading', { name: 'Start with one small win' })).toBeVisible()
  })

  test('what a person saved is still there after the page is reloaded', async ({ page }) => {
    await openApp(page)
    await page.getByRole('button', { name: 'Write more' }).click()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Mark done: Write one sentence about your day' })).toBeVisible()
  })
})
