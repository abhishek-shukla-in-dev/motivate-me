import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { addStep, createGoal, finishStep, goTo, openApp, skipGuide } from './helpers'

test.describe('in-app notifications', () => {
  test('records activity notifications, supports mark read / mark all read / clear all, and passes axe', async ({
    page,
  }) => {
    await openApp(page)
    await skipGuide(page)

    // Initially no unread notifications.
    const bell = page.getByRole('button', { name: /^Notifications/ })
    await expect(bell).toHaveAccessibleName('Notifications')

    // Trigger several notification events across pages.
    await createGoal(page, 'Write book')
    await addStep(page, 'Write book', 'Outline chapter one')
    await finishStep(page, 'Outline chapter one')

    await goTo(page, 'Profile')
    await page.getByLabel('Display name').fill('Asha')
    await page.getByRole('button', { name: 'Save name' }).click()

    // Unread count reflects goal added, step added, step completed, first-step badge, and profile updated.
    await expect(bell).toHaveAccessibleName('Notifications, 5 unread')

    // Open the dropdown panel and run an accessibility scan while it is open.
    await bell.click()
    const panel = page.getByRole('dialog', { name: 'Notifications' })
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Goal created')
    await expect(panel).toContainText('Write book')
    await expect(panel).toContainText('Step completed (+10 XP)')
    await expect(panel).toContainText('Badge earned: First Step')
    await expect(panel).toContainText('Profile updated')

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(axe.violations).toEqual([])

    // Mark a single item read.
    await panel.getByRole('button', { name: 'Mark read: Profile updated' }).click()
    await expect(bell).toHaveAccessibleName('Notifications, 4 unread')

    // Clicking a notification navigates and marks it read.
    await panel.getByRole('button', { name: /^Goal created/ }).click()
    await expect(panel).toBeHidden()
    await expect(page).toHaveURL(/\/goals$/)
    await expect(bell).toHaveAccessibleName('Notifications, 3 unread')

    // Reopen, mark all read, then close with Escape.
    await bell.click()
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Mark all read' }).click()
    await expect(bell).toHaveAccessibleName('Notifications')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()

    // Clear all with two-step confirmation.
    await bell.click()
    await panel.getByRole('button', { name: 'Clear all' }).click()
    await panel.getByRole('button', { name: 'Yes, clear all' }).click()
    await expect(panel).toContainText("You're all caught up.")
  })
})
