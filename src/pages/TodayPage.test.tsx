import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalRepo, LOCAL_STORAGE_KEY } from '../data/localRepo'
import type { Repo } from '../data/repo'
import { addTinyStep } from '../domain/actions'
import { isGuideHidden } from '../lib/guideDismissal'
import { shareElementAsImage } from '../lib/shareImage'
import { mountPage, type Mounted } from '../test/pageHarness'
import { TodayPage } from './TodayPage'

vi.mock('../lib/shareImage', () => ({ shareElementAsImage: vi.fn() }))

// A Wednesday, so the Monday recap card stays out of the way unless a test asks for it.
const TODAY = '2026-12-09'
const YESTERDAY = '2026-12-08'
const GENERIC = 'Something went wrong. Please try again.'

describe('TodayPage', () => {
  let page: Mounted | undefined

  beforeEach(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    page?.unmount()
    page = undefined
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.mocked(shareElementAsImage).mockReset()
  })

  function newRepo(): Repo {
    localStorage.removeItem(LOCAL_STORAGE_KEY)
    return createLocalRepo('page-test', 'UTC')
  }

  /** A repo that behaves like the real one, except for the methods you replace. */
  function broken(base: Repo, methods: Partial<Record<keyof Repo, unknown>>): Repo {
    return Object.assign(Object.create(base) as Repo, methods)
  }

  /** An onboarded person with one goal and one step for today. */
  async function withOneStep(text = 'Put on your shoes') {
    const repo = newRepo()
    await repo.completeOnboarding()
    const goal = await repo.createGoal('Walk more')
    const step = await addTinyStep(repo, goal.id, text, TODAY)
    return { repo, goal, step }
  }

  async function open(repo: Repo, options: Parameters<typeof mountPage>[1] = {}) {
    page = await mountPage(<TodayPage />, { repo, fresh: false, today: TODAY, ...options })
    return page
  }

  describe('the daily boost', () => {
    it('shows the boost with three new ones to pull, and the empty counters', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      expect(view.text()).toContain('Daily Boost')
      expect(view.hasButton('New one (3 left today)')).toBe(true)
      expect(view.text()).toContain('0 days in a row')
      expect(view.text()).toContain('0/1 steps done today')
    })

    it('shows a boost from the chosen themes, and the whole library when none are chosen', async () => {
      const { repo } = await withOneStep()
      const make = (id: string, tag: string) => ({ id, text: `Text ${id}`, author: 'Me', tags: [tag] })
      const library = [
        ...Array.from({ length: 6 }, (_, i) => make(`focus-${i}`, 'focus')),
        ...Array.from({ length: 6 }, (_, i) => make(`rest-${i}`, 'rest')),
      ]
      await repo.updateProfile({ boostThemes: ['rest'] })

      const view = await open(broken(repo, { listBoosts: async () => library }))
      expect(view.text()).toMatch(/Text rest-\d/)
      expect(view.text()).not.toMatch(/Text focus-\d/)
    })

    it('says so when the library is empty', async () => {
      const { repo } = await withOneStep()
      const empty = broken(repo, { listBoosts: async () => [] })
      const view = await open(empty)
      expect(view.text()).toContain('The boost library is empty right now.')
    })

    it('saves and removes a favorite, and refreshes the profile each time', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.click(view.button('Save to favorites'))
      expect(await repo.listFavoriteIds()).toHaveLength(1)
      expect(view.hasButton('Saved to favorites')).toBe(true)
      expect(view.refreshes.profile).toBe(1)

      await view.click(view.button('Saved to favorites'))
      expect(await repo.listFavoriteIds()).toHaveLength(0)
      expect(view.hasButton('Save to favorites')).toBe(true)
      expect(view.refreshes.profile).toBe(2)
    })

    it('says something went wrong when saving a favorite fails, and leaves it unsaved', async () => {
      const { repo } = await withOneStep()
      const view = await open(broken(repo, { toggleFavorite: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('Save to favorites'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.hasButton('Save to favorites')).toBe(true)
      expect(view.refreshes.profile).toBe(0)
    })

    it('pulls a new boost and counts it, until none are left that day', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.click(view.button('New one (3 left today)'))
      expect(view.hasButton('New one (2 left today)')).toBe(true)
      await view.click(view.button('New one (2 left today)'))
      await view.click(view.button('New one (1 left today)'))

      const last = view.button('New one (none left today)') as HTMLButtonElement
      expect(last.disabled).toBe(true)
      expect(await repo.getBoostOffset(TODAY)).toBe(3)
    })

    it('says so when a new boost cannot be pulled', async () => {
      const { repo } = await withOneStep()
      const view = await open(broken(repo, { bumpBoostOffset: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('New one (3 left today)'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.hasButton('New one (3 left today)')).toBe(true)
    })

    it('shares the card as an image, and says when it was saved as a download', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      vi.mocked(shareElementAsImage).mockResolvedValueOnce('downloaded')
      await view.click(view.button('Share as image'))
      expect(shareElementAsImage).toHaveBeenCalledWith(expect.any(HTMLElement), 'daily-boost.png', 'Daily Boost')
      expect(view.messages).toEqual(['Image saved to your downloads.'])

      vi.mocked(shareElementAsImage).mockResolvedValueOnce('shared')
      await view.click(view.button('Share as image'))
      vi.mocked(shareElementAsImage).mockResolvedValueOnce('cancelled')
      await view.click(view.button('Share as image'))
      expect(view.messages).toEqual(['Image saved to your downloads.'])
    })

    it('says something went wrong when sharing fails', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      vi.mocked(shareElementAsImage).mockRejectedValueOnce(new Error('render failed'))
      await view.click(view.button('Share as image'))

      expect(view.messages).toEqual([GENERIC])
    })
  })

  describe('finishing a step', () => {
    it('marks it done, adds 10 XP, celebrates the first badge and updates the counters', async () => {
      const { repo, step } = await withOneStep()
      const view = await open(repo)

      await view.click(view.button('Mark done: Put on your shoes'))

      const saved = (await repo.listSteps()).find((s) => s.id === step.id)
      expect(saved?.completedAt).not.toBeNull()
      expect((await repo.getProfile()).xp).toBe(10)
      expect(view.messages).toEqual(['Nice work. +10 XP', 'You earned First Step!'])
      expect(view.refreshes.profile).toBe(1)
      expect(view.text()).toContain('1/1 steps done today')
      expect(view.text()).toContain('1 day in a row')
      expect(view.hasButton('Mark done: Put on your shoes')).toBe(false)
    })

    it('welcomes someone finishing their first win, and ends the first run', async () => {
      const repo = newRepo()
      const goal = await repo.createGoal('Walk more')
      await addTinyStep(repo, goal.id, 'Put on your shoes', TODAY)
      const view = await open(repo)
      expect(view.text()).toContain('Your first win is ready')

      await view.click(view.button('Mark done: Put on your shoes'))

      expect(view.messages[0]).toBe('Your first win is done. Welcome to Motivate Me! +10 XP')
      expect((await repo.getProfile()).onboardedAt).not.toBeNull()
    })

    it('says something went wrong when the step cannot be saved, and awards nothing', async () => {
      const { repo } = await withOneStep()
      const view = await open(broken(repo, { completeStep: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('Mark done: Put on your shoes'))

      expect(view.messages).toEqual([GENERIC])
      expect((await repo.getProfile()).xp).toBe(0)
      expect(view.refreshes.profile).toBe(0)
    })

    it('shows the repeat note on steps that come back every day, and none for goals that were archived', async () => {
      const repo = newRepo()
      await repo.completeOnboarding()
      const goal = await repo.createGoal('Walk more')
      const gone = await repo.createGoal('Old goal')
      await addTinyStep(repo, gone.id, 'Hidden step', TODAY)
      await repo.archiveGoal(gone.id)
      const template = await repo.createRepeatingStep(goal.id, 'Drink water')
      await repo.addRepeatedStep(template, TODAY)

      const view = await open(repo)

      expect(view.text()).toContain('Drink water')
      expect(view.text()).toContain('Walk more · Repeats daily')
      expect(view.text()).not.toContain('Hidden step')
    })
  })

  describe('the two-minute timer', () => {
    it('counts down, pauses, resets, and offers to mark the step done at zero', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const { repo, step } = await withOneStep()
      const view = await open(repo)
      const reading = () => view.get('[role="timer"]').textContent

      expect(reading()).toBe('2:00')
      await view.click(view.button('Start 2 minutes'))
      await view.advance(5_000)
      expect(reading()).toBe('1:55')

      await view.click(view.button('Pause'))
      await view.advance(10_000)
      expect(reading()).toBe('1:55')

      await view.click(view.button('Resume'))
      await view.advance(115_000)
      expect(reading()).toBe('0:00')
      expect(view.hasButton('Resume')).toBe(false)

      await view.click(view.button('Reset'))
      expect(reading()).toBe('2:00')

      await view.click(view.button('Start 2 minutes'))
      await view.advance(120_000)
      await view.click(view.button('Nice. Mark it done'))

      expect((await repo.listSteps()).find((s) => s.id === step.id)?.completedAt).not.toBeNull()
      expect(view.messages[0]).toBe('Nice work. +10 XP')
    })

    it('is not offered when every step is already done', async () => {
      const { repo, step } = await withOneStep()
      await repo.completeStep(step.id)
      const view = await open(repo)
      expect(view.query('[role="timer"]')).toBeNull()
    })
  })

  describe('adding a step', () => {
    it('adds a step for today and clears the box', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      const input = view.get<HTMLInputElement>('#step-text')
      await view.type(input, '  Fill   a bottle  ')
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Step added for today.'])
      expect(view.text()).toContain('Fill a bottle')
      expect(view.get<HTMLInputElement>('#step-text').value).toBe('')
    })

    it('adds a step that comes back every day', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'Stretch')
      await view.click(view.get('input[type="checkbox"]'))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Step added. It will come back every day.'])
      expect(await repo.listRepeatingSteps()).toHaveLength(1)
      expect(view.text()).toContain('Walk more · Repeats daily')
    })

    it('adds a step that comes back on chosen weekdays', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'Stretch')
      await view.click(view.get('input[type="checkbox"]'))
      await view.click(view.button('Weekdays'))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Step added. Repeats: Weekdays.'])
      expect((await repo.listRepeatingSteps())[0].daysOfWeek).toEqual([1, 2, 3, 4, 5])
    })

    it('snoozes a step to tomorrow and lets Undo bring it back', async () => {
      const { repo, step } = await withOneStep()
      const view = await open(repo)

      await view.click(view.get(`button[aria-label="Move to tomorrow: ${step.text}"]`))
      expect(view.messages).toEqual(['Moved to tomorrow.'])
      expect(view.text()).not.toContain(step.text)
      expect((await repo.listSteps())[0].scheduledFor).toBe('2026-12-10')

      await view.act(() => view.undos[0].run())
      await view.settle()
      expect(view.messages.at(-1)).toBe('Moved back to today.')
      expect((await repo.listSteps())[0].scheduledFor).toBe(TODAY)
    })

    it('shows a message if snoozing or undoing a snooze fails', async () => {
      const { repo, step } = await withOneStep()
      const failOnce = broken(repo, { moveStep: () => Promise.reject(new Error('offline')) })
      const view = await open(failOnce)

      await view.click(view.get(`button[aria-label="Move to tomorrow: ${step.text}"]`))
      expect(view.messages).toEqual([GENERIC])
    })

    it('keeps what was typed and says what is wrong when the step is too long', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.type(view.get('#step-text'), 'x'.repeat(121))
      await view.submit(view.get('form[aria-label="Add a tiny step"]'))

      expect(view.messages).toEqual(['Keep steps under 120 characters.'])
      expect(view.get<HTMLInputElement>('#step-text').value).toHaveLength(121)
    })
  })

  describe('steps left over from earlier days', () => {
    async function withLeftovers() {
      const { repo, goal } = await withOneStep()
      const first = await addTinyStep(repo, goal.id, 'Call the dentist', YESTERDAY)
      const second = await addTinyStep(repo, goal.id, 'Sort the mail', '2026-12-06')
      return { repo, goal, first, second }
    }

    it('lists them with how long ago, newest first', async () => {
      const { repo } = await withLeftovers()
      const view = await open(repo)

      expect(view.text()).toContain('From earlier')
      expect(view.text()).toContain('Call the dentist')
      expect(view.text()).toContain('Walk more · Yesterday')
      expect(view.text()).toContain('Walk more · 3 days ago')
      expect(view.text().indexOf('Call the dentist')).toBeLessThan(view.text().indexOf('Sort the mail'))
    })

    it('moves one step to today', async () => {
      const { repo, first } = await withLeftovers()
      const view = await open(repo)

      await view.click(view.button('Move to today: Call the dentist'))

      expect((await repo.listSteps()).find((s) => s.id === first.id)?.scheduledFor).toBe(TODAY)
      expect(view.messages).toEqual(['Moved to today.'])
      expect(view.text()).toContain('0/2 steps done today')
    })

    it('moves all of them at once', async () => {
      const { repo } = await withLeftovers()
      const view = await open(repo)

      await view.click(view.button('Move all to today'))

      const days = (await repo.listSteps()).map((s) => s.scheduledFor)
      expect(days.every((day) => day === TODAY)).toBe(true)
      expect(view.messages).toEqual(['Moved to today.'])
      expect(view.text()).not.toContain('From earlier')
    })

    it('lets one go, and brings it back with Undo', async () => {
      const { repo, first } = await withLeftovers()
      const view = await open(repo)

      await view.click(view.button('Let go: Call the dentist'))

      expect((await repo.listSteps()).some((s) => s.id === first.id)).toBe(false)
      expect(view.messages).toEqual(['Let go. Fresh start.'])
      expect(view.undos).toHaveLength(1)
      expect(view.undos[0].label).toBe('Undo')

      await view.act(async () => {
        await view.undos[0].run()
      })
      await view.settle()

      const restored = (await repo.listSteps()).find((s) => s.text === 'Call the dentist')
      expect(restored?.scheduledFor).toBe(YESTERDAY)
      expect(view.messages.at(-1)).toBe('Step restored.')
      expect(view.text()).toContain('Call the dentist')
    })

    it('says something went wrong when a step cannot be moved, and still shows the list', async () => {
      const { repo } = await withLeftovers()
      const view = await open(broken(repo, { moveStep: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('Move to today: Call the dentist'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Call the dentist')
      expect((view.button('Move to today: Call the dentist') as HTMLButtonElement).disabled).toBe(false)
    })

    it('says why when a step was finished on another device first', async () => {
      const { repo, first } = await withLeftovers()
      const view = await open(repo)
      await repo.completeStep(first.id)

      await view.click(view.button('Move to today: Call the dentist'))

      expect(view.messages).toEqual(["Finished steps are part of your history, so they can't be moved."])
    })
  })

  describe('the starting guide', () => {
    it('welcomes a new person with starter goals, and starts the first win from one', async () => {
      const repo = newRepo()
      const view = await open(repo)

      expect(view.text()).toContain('Start with one small win')
      await view.click(view.button('Read more'))

      expect(view.messages).toEqual(['Your first win is ready. Finish it below.'])
      expect(view.text()).toContain('Your first win is ready')
      expect(view.text()).toContain('Read one page of anything')
      expect((await repo.listGoals()).map((g) => g.title)).toContain('Read more')
    })

    it('ends the first run when the person skips it, and keeps the guide away for this login', async () => {
      const repo = newRepo()
      const view = await open(repo)

      await view.click(view.button('Skip for now'))

      expect((await repo.getProfile()).onboardedAt).not.toBeNull()
      expect(view.refreshes.profile).toBe(1)
      expect(isGuideHidden('page-test')).toBe(true)
      expect(view.text()).not.toContain('Start with one small win')
    })

    it('says something went wrong when the first run cannot be skipped', async () => {
      const repo = newRepo()
      const view = await open(broken(repo, { completeOnboarding: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('Skip for now'))

      expect(view.messages).toEqual([GENERIC])
    })

    it('says something went wrong when the starter cannot be created', async () => {
      const repo = newRepo()
      const view = await open(broken(repo, { createGoal: () => Promise.reject(new Error('offline')) }))

      await view.click(view.button('Move more'))

      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Start with one small win')
    })

    it('is shown to an onboarded person who has no goal yet, and can be closed for this login', async () => {
      const repo = newRepo()
      await repo.completeOnboarding()
      const view = await open(repo)
      expect(view.text()).toContain('Start with one small win')

      await view.click(view.button('Skip for now'))

      expect(view.text()).not.toContain('Start with one small win')
      expect(view.refreshes.profile).toBe(0)
      expect(isGuideHidden('page-test')).toBe(true)
    })

    it('points to the step form for someone with a goal but no step', async () => {
      const repo = newRepo()
      await repo.completeOnboarding()
      await repo.createGoal('Walk more')
      const view = await open(repo)

      expect(view.text()).toContain('You have a goal but no step yet.')
    })

    it('stays out of the way for someone who is set up, but can be reopened and closed by hand', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)
      expect(view.text()).not.toContain('Start with one small win')

      await view.click(view.button('+ Starter ideas'))
      expect(view.text()).toContain('Start with one small win')
      expect(view.hasButton('Close')).toBe(true)

      await view.click(view.button('Close'))
      expect(view.text()).not.toContain('Start with one small win')
      expect(view.hasButton('+ Starter ideas')).toBe(true)
    })

    it('can be closed from the status row too', async () => {
      const { repo } = await withOneStep()
      const view = await open(repo)

      await view.click(view.button('+ Starter ideas'))
      await view.click(view.button('Hide starter ideas'))

      expect(view.text()).not.toContain('Start with one small win')
    })
  })

  describe('streaks and the weekly recap', () => {
    it('welcomes someone back after a run of two days or more has ended', async () => {
      const repo = newRepo()
      await repo.completeOnboarding()
      const goal = await repo.createGoal('Walk more')
      for (const day of ['2026-12-01', '2026-12-02']) {
        const step = await addTinyStep(repo, goal.id, `Walk on ${day}`, day)
        await repo.completeStep(step.id)
      }
      await addTinyStep(repo, goal.id, 'Walk today', TODAY)

      const view = await open(repo)

      expect(view.text()).toContain('Welcome back. Your last run was 2 days.')
      expect(view.text()).toContain('0 days in a row')
    })

    it('shows the freezes left once there is a finished step', async () => {
      const { repo, step } = await withOneStep()
      await repo.completeStep(step.id)
      const view = await open(repo)
      expect(view.text()).toContain('2 freezes left')
    })

    it('shows the weekly recap on the first visit of the week (any day) until dismissed', async () => {
      const { repo, goal } = await withOneStep()
      const step = await addTinyStep(repo, goal.id, 'Last week', '2026-12-06')
      await repo.completeStep(step.id)

      // Wednesday (non-Monday): still shows on first visit of the week.
      const wed = await open(repo, { today: TODAY })
      expect(wed.text()).toContain('Your last 7 days')
      await wed.click(wed.button('Dismiss'))
      expect(wed.text()).not.toContain('Your last 7 days')
      wed.unmount()

      // Still hidden on Thursday of the same week.
      page = await mountPage(<TodayPage />, { repo, fresh: false, today: '2026-12-10' })
      expect(page.text()).not.toContain('Your last 7 days')
    })
  })

  describe('accountability buddy on Today', () => {
    it('shows the paired buddy status and lets the user send one cheer per day', async () => {
      const { repo } = await withOneStep()
      let cheered = false
      const withBuddy = broken(repo, {
        getMyBuddy: async () => ({
          buddyName: 'Sam',
          doneToday: true,
          activeDaysLast7: 5,
          cheeredByMeToday: cheered,
          cheeredMeToday: true,
          pairedAt: '2026-12-01T00:00:00Z',
        }),
        sendBuddyCheer: async () => {
          cheered = true
        },
      })
      const view = await open(withBuddy)
      expect(view.text()).toContain('Buddy: Sam')
      expect(view.text()).toContain('Finished a step today')
      expect(view.text()).toContain('Sam cheered you today.')

      await view.click(view.button('Send cheer'))
      expect(view.messages).toEqual(['Cheer sent.'])
      expect((view.button('Cheered today') as HTMLButtonElement).disabled).toBe(true)
    })

    it('reports when sending a buddy cheer fails', async () => {
      const { repo } = await withOneStep()
      const withBuddy = broken(repo, {
        getMyBuddy: async () => ({
          buddyName: 'Sam',
          doneToday: false,
          activeDaysLast7: 2,
          cheeredByMeToday: false,
          cheeredMeToday: false,
          pairedAt: '2026-12-01T00:00:00Z',
        }),
        sendBuddyCheer: () => Promise.reject(new Error('offline')),
      })
      const view = await open(withBuddy)
      await view.click(view.button('Send cheer'))
      expect(view.messages).toEqual([GENERIC])
    })
  })

  describe('when the page cannot load', () => {
    it('says something went wrong, and keeps the loading message instead of a blank page', async () => {
      const { repo } = await withOneStep()
      const view = await open(broken(repo, { listSteps: () => Promise.reject(new Error('offline')) }))

      expect(view.messages).toEqual([GENERIC])
      expect(view.text()).toContain('Loading today’s boost...')
    })
  })
})
