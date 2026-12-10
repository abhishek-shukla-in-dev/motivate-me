import { afterEach, describe, expect, it } from 'vitest'
import { mountPage, type Mounted } from '../test/pageHarness'
import { AboutPage } from './AboutPage'

describe('AboutPage', () => {
  let page: Mounted | undefined

  afterEach(() => {
    page?.unmount()
    page = undefined
  })

  it('renders the overview, sections, creator credit, and support email', async () => {
    page = await mountPage(<AboutPage />)

    expect(page.get('h1').textContent).toBe('About Motivate Me')
    expect(page.get<HTMLAnchorElement>('a[href="/"]').textContent).toBe('Back to Motivate Me')

    const text = page.text()
    for (const topic of [
      'Tiny steps. Real progress.',
      'Why it’s built this way'.replace('’', "'"),
      'Who it’s for'.replace('’', "'"),
      'What’s new'.replace('’', "'"),
      'AI features, explained plainly',
      'Accessibility',
      'WCAG 2.1 AA',
      'Abhishek Shukla',
      'abhishek.shukla.in@gmail.com',
      'React, Supabase, and Vercel',
    ]) {
      expect(text).toContain(topic)
    }

    expect(page.get<HTMLAnchorElement>('a[href="mailto:abhishek.shukla.in@gmail.com"]')).not.toBeNull()
    expect(page.get<HTMLAnchorElement>('a[href="/help"]')).not.toBeNull()
    expect(page.get<HTMLAnchorElement>('a[href="/privacy"]')).not.toBeNull()
  })
})
