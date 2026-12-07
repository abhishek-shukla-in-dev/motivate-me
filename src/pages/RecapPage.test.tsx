import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { Badge, Challenge, Checkin, Enrollment, TinyStep } from '../data/types'
import { shareElementAsImage } from '../lib/shareImage'
import { mountPage, type Mounted } from '../test/pageHarness'
import { RecapPage } from './RecapPage'

vi.mock('../lib/shareImage', () => ({ shareElementAsImage: vi.fn() }))

const TODAY = '2026-12-07'
const GENERIC = 'Something went wrong. Please try again.'

const step = (id: string, day: string, done = true): TinyStep => ({
  id,
  goalId: 'g',
  text: id,
  scheduledFor: day,
  completedAt: done ? `${day}T10:00:00Z` : null,
})

const challenge: Challenge = { id: 'c1', title: 'Seven days', description: '', durationDays: 7, xpReward: 100 }
const enrollment: Enrollment = {
  id: 'e1',
  challengeId: 'c1',
  startDay: '2026-12-01',
  status: 'active',
  durationDays: 7,
  xpReward: 100,
}
const checkin = (dayNumber: number, dayKey: string): Checkin => ({ enrollmentId: 'e1', dayNumber, dayKey })

interface Data {
  steps?: TinyStep[]
  checkins?: Checkin[]
  badges?: Badge[]
  enrollments?: Enrollment[]
  challenges?: Challenge[]
}

describe('RecapPage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    vi.mocked(shareElementAsImage).mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.restoreAllMocks()
  })

  async function open(data: Data = {}, overrides: Partial<Repo> = {}) {
    const base = createLocalRepo('recap-test', 'UTC')
    const repo: Repo = {
      ...base,
      listSteps: async () => data.steps ?? [],
      listCheckins: async () => data.checkins ?? [],
      listBadges: async () => data.badges ?? [],
      listEnrollments: async () => data.enrollments ?? [],
      listChallenges: async () => data.challenges ?? [],
      ...overrides,
    }
    page = await mountPage(<RecapPage />, { repo, fresh: false, today: TODAY })
    return page
  }

  it('shows a quiet week kindly, with no shame', async () => {
    const view = await open()
    expect(view.text()).toContain('Your last 7 days')
    expect(view.text()).toContain('Dec 1 to Dec 7')
    expect(view.text()).toContain('Every week starts with one small step. Yours can start today.')
    expect(view.text()).toContain('Challenge check-ins and new badges will show up here.')
  })

  it('shows the counts for the week, and the week before', async () => {
    const view = await open({
      steps: [
        step('a', '2026-12-05'),
        step('b', '2026-12-06'),
        step('c', '2026-12-07'),
        step('open', '2026-12-07', false),
        step('old', '2026-11-30'),
      ],
    })

    expect(view.text()).toContain('3Tiny steps')
    expect(view.text()).toContain('3/7Active days')
    expect(view.text()).toContain('30XP earned')
    expect(view.text()).toContain('3Day streak')
    expect(view.text()).toContain('3 active days. Each one counts.')
    expect(view.text()).toContain('The seven days before: 1 tiny step across 1 active day.')
  })

  it('uses the plural for the week before', async () => {
    const view = await open({ steps: [step('a', '2026-12-07'), step('b', '2026-11-29'), step('c', '2026-11-30')] })
    expect(view.text()).toContain('1 active day. Each one counts.')
    expect(view.text()).toContain('The seven days before: 2 tiny steps across 2 active days.')
  })

  it('says so when the week before was empty', async () => {
    const view = await open({ steps: [step('a', '2026-12-07')] })
    expect(view.text()).toContain('The seven days before: 0 tiny steps across 0 active days.')
  })

  it('cheers four or more days, and a full week', async () => {
    const four = await open({
      steps: ['01', '02', '03', '04'].map((d) => step(d, `2026-12-${d}`)),
    })
    expect(four.text()).toContain('4 active days. Consistency is taking shape.')
    four.unmount()

    const seven = await open({
      steps: ['01', '02', '03', '04', '05', '06', '07'].map((d) => step(d, `2026-12-${d}`)),
    })
    expect(seven.text()).toContain('Every single day this week. That is real momentum.')
    expect(seven.text()).toContain('7/7Active days')
  })

  it('lists challenge check-ins and new badges under Highlights', async () => {
    const view = await open({
      steps: [step('a', '2026-12-06')],
      challenges: [challenge],
      enrollments: [enrollment],
      checkins: [checkin(1, '2026-12-05'), checkin(2, '2026-12-06')],
      badges: [
        { key: 'first_step', earnedAt: '2026-12-06T09:00:00Z' },
        { key: 'streak_3', earnedAt: '2026-11-01T09:00:00Z' },
      ],
    })

    expect(view.text()).toContain('Seven days: checked in 2 times')
    expect(view.text()).toContain('New badge: First Step. Completed your first tiny step.')
    expect(view.text()).not.toContain('On a Roll')
    expect(view.text()).not.toContain('Challenge check-ins and new badges will show up here.')
  })

  it('says "1 time" for a single check-in', async () => {
    const view = await open({
      challenges: [challenge],
      enrollments: [enrollment],
      checkins: [checkin(1, '2026-12-06')],
    })
    expect(view.text()).toContain('Seven days: checked in 1 time')
    expect(view.text()).not.toContain('1 times')
  })

  it('shows a loading line until the week is ready', async () => {
    let finish: (steps: TinyStep[]) => void = () => {}
    const view = await open({}, { listSteps: () => new Promise((resolve) => (finish = resolve)) })
    expect(view.text()).toContain('Putting your week together...')
    await view.act(() => finish([]))
    expect(view.text()).toContain('Your last 7 days')
  })

  it('says something went wrong when the week cannot be built', async () => {
    const view = await open({}, { listSteps: () => Promise.reject(new Error('offline')) })
    expect(view.messages).toEqual([GENERIC])
    expect(view.text()).toContain('Putting your week together...')
  })

  describe('sharing', () => {
    it('shares the card as an image under a clear name', async () => {
      vi.mocked(shareElementAsImage).mockResolvedValue('shared')
      const view = await open({ steps: [step('a', '2026-12-07')] })

      await view.click(view.button('Share as image'))

      expect(shareElementAsImage).toHaveBeenCalledTimes(1)
      const [element, filename, title] = vi.mocked(shareElementAsImage).mock.calls[0]
      expect((element as HTMLElement).textContent).toContain('Weekly recap')
      expect(filename).toBe('weekly-recap.png')
      expect(title).toBe('My week with Motivate Me')
      expect(view.messages).toEqual([])
    })

    it('says when the image was saved as a download', async () => {
      vi.mocked(shareElementAsImage).mockResolvedValue('downloaded')
      const view = await open()
      await view.click(view.button('Share as image'))
      expect(view.messages).toEqual(['Image saved to your downloads.'])
    })

    it('says something went wrong when the image cannot be made', async () => {
      vi.mocked(shareElementAsImage).mockRejectedValue(new Error('canvas failed'))
      const view = await open()
      await view.click(view.button('Share as image'))
      expect(view.messages).toEqual([GENERIC])
    })
  })
})
