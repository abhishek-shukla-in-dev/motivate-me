import { afterEach, describe, expect, it } from 'vitest'
import { mountPage, type Mounted } from '../test/pageHarness'
import { PrivacyPage } from './PrivacyPage'

describe('PrivacyPage', () => {
  let page: Mounted | undefined

  afterEach(() => {
    page?.unmount()
    page = undefined
  })

  it('links back to the app and names every kind of data we keep', async () => {
    page = await mountPage(<PrivacyPage />)

    expect(page.get('h1').textContent).toBe('Privacy and data')
    expect(page.get<HTMLAnchorElement>('a[href="/"]').textContent).toBe('Back to Motivate Me')

    const text = page.text()
    for (const topic of ['boost themes you pick', 'target date', 'goals', 'tiny steps', 'challenge check-ins', 'favorites', 'badges', 'XP', 'notes you post']) {
      expect(text.toLowerCase()).toContain(topic.toLowerCase())
    }
  })

  it('explains that reactions and starred wall notes are private/anonymous and removed with the account', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Reactions and favorites.')
    expect(text).toContain('other people see only how many hearts a note has, never who reacted')
    expect(text).toContain('deleted with your account')
  })

  it('explains what an accountability buddy can and cannot see', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()
    expect(text).toContain('Accountability buddy.')
    expect(text).toContain('strictly one-to-one')
    expect(text).toContain('never see your email address, goals, step text, or notes')
  })

  it('explains that in-app notifications are private, clearable, and removed with the account', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()
    expect(text).toContain('Notifications.')
    expect(text).toContain('up to 100 recent updates')
    expect(text).toContain('Only you can see them')
    expect(text).toContain('deleted with your account')
  })

  it('says what is sent to the AI provider for each kind of idea, and nothing more', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Step ideas.')
    expect(text).toContain('the title of that goal is sent to Anthropic')
    expect(text).toContain('Goal ideas.')
    expect(text).toContain('the titles of your active goals are sent to Anthropic')
    expect(text).toContain('The built-in goal ideas are never sent anywhere.')
    expect(text).toContain('limit it to 10 a day')
  })

  it('explains sign-in data and deleting an account without MVP or local-mode disclaimers', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Signing in.')
    expect(text).toContain('never shown to other members')
    expect(text).toContain('You can delete your account and all of your data from your Profile page at any time.')
    expect(text).not.toContain('summary for the MVP')
    expect(text).not.toContain('In local mode')
  })

  it('describes what the admin can and cannot see', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Admin moderation.')
    expect(text).toContain('see all wall notes')
    expect(text).toContain('Admin account actions.')
    expect(text).toContain('clear its activity data')
    expect(text).toContain('The log never contains the text of notes, feedback, announcements or goals.')
  })
})
