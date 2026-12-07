import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import type { Badge, Challenge, Checkin, Enrollment, Goal, TinyStep } from '../data/types'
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
  goals?: Goal[]
  archivedGoals?: Goal[]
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
      listGoals: async () => data.goals ?? [],
      listArchivedGoals: async () => data.archivedGoals ?? [],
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

  describe('history', () => {
    const goal = (id: string, title: string): Goal => ({ id, title, archived: false, createdAt: '2026-01-01T00:00:00Z', targetDay: null, completedAt: null })
    const stepFor = (id: string, day: string, goalId: string, text = id): TinyStep => ({ ...step(id, day), goalId, text })

    it('shows totals and an empty grid for someone who has not started', async () => {
      const view = await open()
      expect(view.text()).toContain('Your history')
      expect(view.text()).toContain('Steps finished0')
      expect(view.text()).toContain('Longest streak0')
      expect(view.text()).toContain('Last 12 weeks')
      expect(view.text()).not.toContain('Steps finished by goal')
      expect(view.container.querySelectorAll('[aria-pressed]')).toHaveLength(0)
    })

    it('shows all-time totals, not only the last week', async () => {
      const view = await open({
        steps: [
          ...['2026-10-01', '2026-10-02', '2026-10-03'].map((d, i) => step(`old${i}`, d)),
          step('a', '2026-12-06'),
          step('b', '2026-12-07'),
        ],
      })
      expect(view.text()).toContain('Steps finished5')
      expect(view.text()).toContain('Active days5')
      expect(view.text()).toContain('Longest streak3')
      expect(view.text()).toContain('Current streak2')
    })

    it('labels every cell for a screen reader and makes only active days buttons', async () => {
      const view = await open({
        steps: [step('a', '2026-12-05'), step('b', '2026-12-05')],
        challenges: [challenge],
        enrollments: [enrollment],
        checkins: [checkin(1, '2026-12-06')],
      })
      expect(view.button('Dec 5: 2 steps').getAttribute('aria-pressed')).toBe('false')
      expect(view.button('Dec 6: 1 check-in')).toBeTruthy()
      const quiet = view.get('[role="img"][aria-label="Dec 4: no activity"]')
      expect(quiet.tagName).toBe('SPAN')
      expect(view.container.querySelectorAll('[role="img"], [aria-pressed]').length).toBe(84 - 6)
    })

    it('shows what was finished on a chosen day, and hides it again on a second press', async () => {
      const view = await open({
        steps: [stepFor('a', '2026-12-05', 'g1', 'Write the intro'), stepFor('b', '2026-12-05', 'g1', 'Call Sam')],
        goals: [goal('g1', 'Report')],
      })
      expect(view.text()).not.toContain('Write the intro')

      await view.click(view.button('Dec 5: 2 steps'))
      expect(view.button('Dec 5: 2 steps').getAttribute('aria-pressed')).toBe('true')
      expect(view.text()).toContain('Dec 5Write the introCall Sam')

      await view.click(view.button('Dec 5: 2 steps'))
      expect(view.text()).not.toContain('Write the intro')
    })

    it('switches the list when another day is chosen, and mentions check-ins', async () => {
      const view = await open({
        steps: [stepFor('a', '2026-12-05', 'g1', 'First thing'), stepFor('b', '2026-12-06', 'g1', 'Second thing')],
        goals: [goal('g1', 'Report')],
        challenges: [challenge],
        enrollments: [enrollment],
        checkins: [checkin(1, '2026-12-06'), checkin(2, '2026-12-06')],
      })
      await view.click(view.button('Dec 5: 1 step'))
      expect(view.text()).toContain('First thing')
      await view.click(view.button('Dec 6: 1 step, 2 check-ins'))
      expect(view.text()).toContain('Second thing')
      expect(view.text()).toContain('2 challenge check-ins.')
      expect(view.text()).not.toContain('First thing')
    })

    it('says "1 challenge check-in" for a day with only a single check-in', async () => {
      const view = await open({ challenges: [challenge], enrollments: [enrollment], checkins: [checkin(1, '2026-12-06')] })
      await view.click(view.button('Dec 6: 1 check-in'))
      expect(view.text()).toContain('1 challenge check-in.')
      expect(view.text()).not.toContain('1 challenge check-ins')
    })

    it('lists steps finished by goal and marks archived goals', async () => {
      const view = await open({
        steps: [
          stepFor('a', '2026-12-05', 'g1'),
          stepFor('b', '2026-12-06', 'g1'),
          stepFor('c', '2026-12-06', 'g2'),
          stepFor('d', '2026-12-06', 'g3'),
        ],
        goals: [goal('g1', 'Report')],
        archivedGoals: [
          goal('g2', 'Old plan'),
          { ...goal('g3', 'Shipped'), archived: true, completedAt: '2026-12-06T12:00:00Z' },
        ],
      })
      expect(view.text()).toContain('Steps finished by goal')
      expect(view.text()).toContain('Report2')
      expect(view.text()).toContain('Old plan (archived)1')
      expect(view.text()).toContain('Shipped (done)1')
    })

    it('says something went wrong when the goals cannot be read', async () => {
      const view = await open({}, { listArchivedGoals: () => Promise.reject(new Error('offline')) })
      expect(view.messages).toEqual([GENERIC])
    })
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
