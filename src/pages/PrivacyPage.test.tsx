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

  it('explains that reactions are anonymous, counted, and removed with the account', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Reactions.')
    expect(text).toContain('other people see only how many people reacted, never who')
    expect(text).toContain('deleted with your account')
    expect(text).toContain('an export of an account includes that account\'s own reactions')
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
    expect(text).toContain('an admin export of your account includes them')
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

  it('explains sign-in data, deleting an account, and what stays in this browser', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Signing in.')
    expect(text).toContain('never shown to other people')
    expect(text).toContain('You can delete your account and all of your data from your Profile page at any time.')
    expect(text).toContain('all data stays in this browser')
  })

  it('describes what the admin can and cannot see', async () => {
    page = await mountPage(<PrivacyPage />)
    const text = page.text()

    expect(text).toContain('Admin moderation.')
    expect(text).toContain('The summary never includes goal, step or note text')
    expect(text).toContain('shows display names and counts only, never email addresses')
    expect(text).toContain('The log never contains the text of notes, feedback, announcements or goals.')
  })
})
