import { expect, test } from '@playwright/test'
import { addStep, createGoal, finishStep, goTo, openApp, skipGuide } from './helpers'

test.describe('goals and steps', () => {
  test('a goal gets a step that is finished from Today', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Learn to cook')
    await addStep(page, 'Learn to cook', 'Chop one onion')

    await goTo(page, 'Today')
    await expect(page.getByText('0/1 steps done today')).toBeVisible()
    await finishStep(page, 'Chop one onion')
    await expect(page.getByText('1/1 steps done today')).toBeVisible()
  })

  test('a goal can be archived and brought back', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Sleep earlier')

    await page.getByRole('button', { name: 'Archive goal: Sleep earlier' }).click()
    await expect(page.getByRole('heading', { name: 'Sleep earlier' })).toHaveCount(0)

    await page.getByText('Archived goals (1)').click()
    await page.getByRole('button', { name: 'Restore goal: Sleep earlier' }).click()
    await expect(page.getByRole('heading', { name: 'Sleep earlier' })).toBeVisible()
  })

  test('a target date is saved and cleared', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Run a 5k')

    const target = new Date()
    target.setDate(target.getDate() + 30)
    const day = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`

    await page.getByLabel('Target date (optional)').fill(day)
    await expect(page.getByText(/30 days left|in 30 days/i)).toBeVisible()

    await page.getByRole('button', { name: 'Clear target date: Run a 5k' }).click()
    await expect(page.getByLabel('Target date (optional)')).toHaveValue('')
  })

  test('finishing a goal earns the Finisher badge, and it can be reopened', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Paint the fence')

    await page.getByRole('button', { name: 'Mark done: Paint the fence' }).click()
    await expect(page.getByRole('status').getByText(/Goal done\. You earned Finisher!/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Paint the fence' })).toHaveCount(0)

    await page.getByText('Completed goals (1)').click()
    await page.getByRole('button', { name: 'Reopen goal: Paint the fence' }).click()
    await expect(page.getByRole('heading', { name: 'Paint the fence' })).toBeVisible()
  })

  test('the Undo button in the toast takes a finished goal back', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Call Grandma')

    await page.getByRole('button', { name: 'Mark done: Call Grandma' }).click()
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('heading', { name: 'Call Grandma' })).toBeVisible()
  })

  test('a repeating step can use a weekday schedule and an unfinished step can snooze to tomorrow', async ({ page }) => {
    // Wednesday June 10, 2026
    await page.clock.install({ time: new Date(2026, 5, 10, 9, 0) })
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Stretch daily')

    await page.getByLabel(/Tiny step, about/).fill('Touch toes')
    await page.getByLabel('Repeat on a schedule').check()
    await page.getByRole('button', { name: 'Weekdays' }).click()
    await page.getByRole('button', { name: 'Add for today' }).click()
    await expect(page.getByText('· Weekdays')).toBeVisible()

    await addStep(page, 'Stretch daily', 'Buy a mat')

    await goTo(page, 'Today')
    await expect(page.getByRole('button', { name: 'Mark done: Touch toes' })).toBeVisible()
    await page.getByRole('button', { name: 'Move to tomorrow: Buy a mat' }).click()
    await expect(page.getByRole('button', { name: 'Mark done: Buy a mat' })).toHaveCount(0)
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('button', { name: 'Mark done: Buy a mat' })).toBeVisible()
  })
})
