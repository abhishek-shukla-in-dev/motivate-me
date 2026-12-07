import { expect, test } from '@playwright/test'
import { addStep, createGoal, goTo, openApp, skipGuide } from './helpers'

test.describe('keyboard only', () => {
  test('the first Tab stop is the skip link, and it moves to the main content', async ({ page }) => {
    await openApp(page)
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()

    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#main$/)
  })

  test('a first win can be finished without a mouse', async ({ page }) => {
    await openApp(page)
    await page.getByRole('button', { name: 'Tidy up' }).focus()
    await page.keyboard.press('Enter')

    const done = page.getByRole('button', { name: 'Mark done: Put away five things' })
    await expect(done).toBeVisible()
    await done.focus()
    await page.keyboard.press('Space')
    await expect(page.getByText('1/1 steps done today')).toBeVisible()
  })

  test('Undo is the first Tab stop from the top of the page, so it can be reached in time', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Paint the fence')

    const finish = page.getByRole('button', { name: 'Mark done: Paint the fence' })
    await finish.focus()
    await page.keyboard.press('Enter')
    const undo = page.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeVisible()

    // Back to the start of the page, as if the person had just landed on it.
    await page.evaluate(() => {
      document.body.setAttribute('tabindex', '-1')
      document.body.focus()
      document.body.removeAttribute('tabindex')
    })
    await page.keyboard.press('Tab')
    await expect(undo).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Paint the fence' })).toBeVisible()
  })

  test('an Undo message waits while it has focus and outlasts the old six seconds', async ({ page }) => {
    await page.clock.install()
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Paint the fence')
    await page.getByRole('button', { name: 'Mark done: Paint the fence' }).click()
    const undo = page.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeVisible()

    await page.clock.runFor(8000)
    await expect(undo).toBeVisible()

    await undo.focus()
    await page.clock.runFor(60_000)
    await expect(undo).toBeVisible()

    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await page.clock.runFor(10_500)
    await expect(undo).toHaveCount(0)
  })

  test('the check-in form opens, closes with Cancel and keeps its button reachable', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await goTo(page, 'Challenges')
    await page.getByRole('button', { name: 'Join challenge' }).first().click()

    await page.getByRole('button', { name: 'Check in for today' }).focus()
    await page.keyboard.press('Enter')
    const note = page.getByLabel(/Check-in note/)
    await expect(note).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(note).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check in for today' })).toBeVisible()
  })

  test('every control on every page shows where keyboard focus is', async ({ page }) => {
    await openApp(page)
    await skipGuide(page)
    await createGoal(page, 'Practise piano')
    await addStep(page, 'Practise piano', 'Play one scale')

    const invisible: string[] = []
    for (const name of ['Today', 'Goals', 'Challenges', 'Recap', 'Wall', 'Favorites', 'Profile']) {
      await goTo(page, name)
      const count = await page
        .locator('main button:visible, main a:visible, main input:visible, main textarea:visible, main select:visible, main summary:visible')
        .count()
      // Start at the top of the page and walk through every stop.
      await page.evaluate(() => {
        document.body.setAttribute('tabindex', '-1')
        document.body.focus()
        document.body.removeAttribute('tabindex')
      })
      for (let i = 0; i < count + 12; i++) {
        await page.keyboard.press('Tab')
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null
          if (!el || el === document.body) return null
          const style = getComputedStyle(el)
          // A date field has several Tab stops inside it. The calendar button is drawn and outlined by
          // the browser itself, and the field then reports no focus ring of its own.
          if (el instanceof HTMLInputElement && el.type === 'date' && !el.matches(':focus-visible')) return null
          const hasOutline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
          const hasShadow = style.boxShadow !== 'none'
          const label = el.getAttribute('aria-label') ?? (el.textContent?.trim().slice(0, 40) || el.id || el.getAttribute('type') || el.tagName)
          return { label: `${el.tagName.toLowerCase()} "${label}"`, visible: hasOutline || hasShadow }
        })
        if (info && !info.visible) invisible.push(`${name}: ${info.label}`)
      }
    }
    expect([...new Set(invisible)]).toEqual([])
  })
})
