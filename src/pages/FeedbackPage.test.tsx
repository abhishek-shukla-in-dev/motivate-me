import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { mountPage, type Mounted } from '../test/pageHarness'
import { FeedbackPage } from './FeedbackPage'

describe('FeedbackPage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  async function open(overrides: Partial<Repo> = {}) {
    const repo: Repo = { ...createLocalRepo('feedback-test', 'UTC'), ...overrides }
    page = await mountPage(<FeedbackPage />, { repo, fresh: false })
    return page
  }

  const box = (view: Mounted) => view.get<HTMLTextAreaElement>('#feedback-body')

  it('keeps Send off until there is something to say', async () => {
    const view = await open()
    expect((view.button('Send feedback') as HTMLButtonElement).disabled).toBe(true)
    await view.type(box(view), '   ')
    expect((view.button('Send feedback') as HTMLButtonElement).disabled).toBe(true)
    await view.type(box(view), 'Hello')
    expect((view.button('Send feedback') as HTMLButtonElement).disabled).toBe(false)
  })

  it('sends the trimmed feedback, clears the box and says thanks', async () => {
    const sendFeedback = vi.fn(async () => {})
    const view = await open({ sendFeedback })

    await view.type(box(view), '  The timer is great  ')
    await view.submit(box(view).closest('form')!)

    expect(sendFeedback).toHaveBeenCalledExactlyOnceWith('The timer is great', null)
    expect(view.text()).toContain('Thanks. Your feedback was sent.')
    expect(box(view).value).toBe('')
  })

  it('takes the thank-you away as soon as the person starts writing again', async () => {
    const view = await open({ sendFeedback: async () => {} })
    await view.type(box(view), 'One')
    await view.submit(box(view).closest('form')!)
    expect(view.text()).toContain('Thanks. Your feedback was sent.')

    await view.type(box(view), 'Two')

    expect(view.text()).not.toContain('Thanks. Your feedback was sent.')
  })

  it('says something went wrong, and keeps the text, when sending fails', async () => {
    const view = await open({ sendFeedback: () => Promise.reject(new Error('offline')) })

    await view.type(box(view), 'Please keep this')
    await view.submit(box(view).closest('form')!)

    expect(view.get('[role="alert"]').textContent).toBe('Something went wrong. Please try again.')
    expect(view.text()).not.toContain('Thanks. Your feedback was sent.')
    expect(box(view).value).toBe('Please keep this')
    expect((view.button('Send feedback') as HTMLButtonElement).disabled).toBe(false)
  })

  it('has no way back when it was not opened from another page', async () => {
    const view = await open()
    expect(view.hasButton('Back to where you were')).toBe(false)
  })
})
