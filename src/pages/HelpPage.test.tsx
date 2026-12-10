import { afterEach, describe, expect, it } from 'vitest'
import { mountPage, type Mounted } from '../test/pageHarness'
import { HelpPage } from './HelpPage'

describe('HelpPage', () => {
  let page: Mounted | undefined

  afterEach(() => {
    page?.unmount()
    page = undefined
  })

  it('renders the overview, core capabilities, use cases, FAQs, and support links', async () => {
    page = await mountPage(<HelpPage />)

    expect(page.get('h1').textContent).toBe('Help & Guide')
    const text = page.text()
    expect(text).toContain('Why Motivate Me works')
    expect(text).toContain('Core capabilities')
    expect(text).toContain('Common ways people use Motivate Me')
    expect(text).toContain('Frequently asked questions')
    expect(text).toContain('Still need a hand?')

    for (const topic of ['Daily Boost', 'Just Start', 'Repeating Steps', 'Challenges', '12-Week Activity Heatmap', 'Wall & Favorites', '1:1 Accountability Buddy']) {
      expect(text).toContain(topic)
    }

    for (const href of ['/', '/goals', '/challenges', '/recap', '/wall', '/favorites', '/profile', '/feedback', '/privacy']) {
      expect(page.container.querySelector(`a[href="${href}"]`)).not.toBeNull()
    }
  })

  it('filters sections by search query and clears back to the full guide', async () => {
    page = await mountPage(<HelpPage />)
    const input = page.get<HTMLInputElement>('#help-search')

    await page.type(input, 'freeze')
    expect(page.text()).toContain('Streaks & Automatic Freezes')
    expect(page.text()).toContain('What happens if I miss a day?')
    expect(page.text()).not.toContain('Why Motivate Me works')

    await page.click(page.button('Clear'))
    expect(input.value).toBe('')
    expect(page.text()).toContain('Why Motivate Me works')
  })

  it('shows a helpful empty state when no topics match the search query', async () => {
    page = await mountPage(<HelpPage />)
    const input = page.get<HTMLInputElement>('#help-search')

    await page.type(input, 'zzzz-nonexistent-topic')
    expect(page.text()).toContain('No help topics matched “zzzz-nonexistent-topic”.')

    await page.click(page.button('Clear search'))
    expect(input.value).toBe('')
    expect(page.text()).toContain('Core capabilities')
  })
})
