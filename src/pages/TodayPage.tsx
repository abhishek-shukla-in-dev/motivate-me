import { useMemo, useState } from 'react'
import { BoostCard } from '../components/BoostCard'
import { AddStepForm } from '../components/AddStepForm'
import { CarryOverCard } from '../components/CarryOverCard'
import { suggestIdeas } from '../lib/stepIdeas'
import { JustStartTimer } from '../components/JustStartTimer'
import { cardClass, buttonPrimary, buttonSecondary } from '../components/ui'
import { useApp, type NotifyAction } from '../app/appContext'
import type { BadgeKey } from '../data/types'
import {
  addRepeatingStep,
  addTinyStep,
  completeTinyStep,
  moveStepToToday,
  moveStepsToToday,
  removeTinyStep,
  restoreRemovedStep,
  skipOnboarding,
  snoozeStepToTomorrow,
  startFirstWin,
  syncRepeatingSteps,
  toggleFavoriteBoost,
} from '../domain/actions'
import { DAILY_BOOST_COUNT, pickDailyBoosts } from '../domain/boost'
import { carryOverSteps } from '../domain/carryOver'
import { FirstChecklist } from '../components/FirstChecklist'
import { FirstRunCard } from '../components/FirstRunCard'
import type { StarterGoal } from '../data/starterGoals'
import { BADGE_INFO } from '../domain/progress'
import {
  badgeEarnedNotification,
  goalAddedNotification,
  stepAddedNotification,
  stepCompletedNotification,
} from '../domain/notifications'
import { ALL_WEEKDAYS, formatRepeatSchedule } from '../domain/repeatSchedule'
import { streakStatus } from '../domain/streaks'
import { friendlyError } from '../lib/errors'
import { daysBetween, type Weekday } from '../lib/time'
import { dismissFirstChecklist, isFirstChecklistPending, markFirstChecklistPending } from '../lib/firstChecklist'
import { hideGuide, isGuideHidden } from '../lib/guideDismissal'
import { WeeklyRecapCard } from '../components/WeeklyRecapCard'
import { useLoader } from '../lib/useLoader'
import type { Goal, TinyStep } from '../data/types'

// Stable empty fallbacks so memoized values don't recompute on every render.
const NO_GOALS: Goal[] = []
const NO_STEPS: TinyStep[] = []

export function TodayPage() {
  const { repo, userId, profile, settings, today, refreshProfile, notify, pushNotification } = useApp()
  const [boostIndex, setBoostIndex] = useState(0)
  // The guide card shows in three cases: during the first run, whenever the user
  // has no goal or no step (every login, until they close it), and when an
  // onboarded user reopens it from the status row.
  const [showStarterIdeas, setShowStarterIdeas] = useState(false)
  const [guideHidden, setGuideHidden] = useState(() => isGuideHidden(userId))
  const [checklistOn, setChecklistOn] = useState(() => isFirstChecklistPending(userId))
  const inFirstRun = !profile.onboardedAt
  const [movingLeftovers, setMovingLeftovers] = useState(false)

  // A new array each time the profile reloads would refetch everything, so depend on its contents.
  const themesKey = profile.boostThemes.join(',')
  const { data, reload } = useLoader(
    async () => {
      // Habits that repeat daily get today's copy before steps are listed.
      await syncRepeatingSteps(repo, today)
      const [allBoosts, favoriteIds, goals, steps, buddy, enrollments] = await Promise.all([
        repo.listBoosts(),
        repo.listFavoriteIds(),
        repo.listGoals(),
        repo.listSteps(),
        repo.getMyBuddy(today).catch(() => null),
        repo.listEnrollments().catch(() => []),
      ])
      const dailyBoosts = pickDailyBoosts(allBoosts, userId, today, DAILY_BOOST_COUNT, profile.boostThemes)
      return { dailyBoosts, favoriteIds, goals, steps, buddy, enrollments }
    },
    [repo, userId, today, themesKey],
    (error) => notify(friendlyError(error)),
  )

  const dailyBoosts = data?.dailyBoosts ?? []
  const safeBoostIndex = dailyBoosts.length > 0 ? Math.min(boostIndex, dailyBoosts.length - 1) : 0
  const boost = dailyBoosts[safeBoostIndex] ?? null
  const favorites = useMemo(() => new Set(data?.favoriteIds ?? []), [data?.favoriteIds])
  const goals = data?.goals ?? NO_GOALS
  const steps = data?.steps ?? NO_STEPS
  const buddy = data?.buddy ?? null

  const finishedDays = useMemo(
    () => steps.filter((s) => s.completedAt).map((s) => s.scheduledFor),
    [steps],
  )
  const streakInfo = useMemo(() => streakStatus(finishedDays, today), [finishedDays, today])
  const streak = streakInfo.streak
  const lastFinished = finishedDays.reduce((latest, day) => (day > latest ? day : latest), '')
  // After a run ends, welcome the user back for a week.
  const showWelcomeBack =
    streak === 0 && streakInfo.previousRun >= 2 && lastFinished !== '' && daysBetween(lastFinished, today) <= 7

  const goalTitle = useMemo(() => new Map(goals.map((g) => [g.id, g.title])), [goals])
  const todaySteps = steps.filter((s) => s.scheduledFor === today && goalTitle.has(s.goalId))
  const nextStep = todaySteps.find((s) => s.completedAt === null)
  const doneCount = todaySteps.filter((s) => s.completedAt).length
  // Wait for the data so the guide does not flash for users who already have goals.
  const hasGoals = goals.length > 0
  const hasSteps = steps.some((s) => goalTitle.has(s.goalId))
  const needsGuide = data !== null && (!hasGoals || !hasSteps)
  const showCard = inFirstRun || showStarterIdeas || (needsGuide && !guideHidden)
  const tookOptionalNextStep = (data?.enrollments.length ?? 0) > 0 || buddy !== null
  const showChecklist = checklistOn && !showCard && !tookOptionalNextStep
  const leftovers = useMemo(
    () => carryOverSteps(steps, new Set(goals.map((g) => g.id)), today),
    [steps, goals, today],
  )

  function celebrate(keys: BadgeKey[]) {
    if (keys.length === 0) return
    notify(keys.map((k) => `You earned ${BADGE_INFO[k].label}!`).join(' '))
    for (const key of keys) {
      void pushNotification(badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description))
    }
  }

  async function handleFavorite() {
    if (!boost) return
    try {
      await toggleFavoriteBoost(repo, boost.id, today)
      reload()
      await refreshProfile()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleComplete(stepId: string) {
    const firstWin = !profile.onboardedAt
    const stepText = steps.find((s) => s.id === stepId)?.text ?? 'Tiny step'
    try {
      const earned = await completeTinyStep(repo, stepId, today)
      reload()
      await refreshProfile()
      if (firstWin) {
        markFirstChecklistPending(userId)
        setChecklistOn(true)
      }
      notify(firstWin ? 'Your first win is done. Welcome to Motivate Me! +10 XP' : 'Nice work. +10 XP')
      void pushNotification(stepCompletedNotification(stepText))
      celebrate(earned)
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handlePickStarter(starter: StarterGoal) {
    try {
      await startFirstWin(repo, starter, today)
      setShowStarterIdeas(false)
      reload()
      notify('Your first win is ready. Finish it below.')
      void pushNotification(goalAddedNotification(starter.title))
      void pushNotification(stepAddedNotification(starter.firstStep))
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleDismissCard() {
    // Hide for this login only. The guide returns next login while a goal or step is missing.
    hideGuide(userId)
    setGuideHidden(true)
    setShowStarterIdeas(false)
    if (!inFirstRun) return
    try {
      await skipOnboarding(repo)
      await refreshProfile()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleAddStep(
    goalId: string,
    text: string,
    repeat: boolean,
    daysOfWeek?: Weekday[],
  ): Promise<boolean> {
    try {
      let badges: BadgeKey[] = []
      if (repeat) badges = await addRepeatingStep(repo, goalId, text, today, daysOfWeek)
      else await addTinyStep(repo, goalId, text, today)
      reload()
      const schedule = formatRepeatSchedule(daysOfWeek ?? ALL_WEEKDAYS)
      const repeatMessage =
        schedule === 'Every day'
          ? 'Step added. It will come back every day.'
          : `Step added. Repeats: ${schedule}.`
      const message = repeat ? repeatMessage : 'Step added for today.'
      const earned = badges.map((key) => BADGE_INFO[key].label)
      notify(earned.length > 0 ? `${message} You earned ${earned.join(', ')}!` : message)
      void pushNotification(stepAddedNotification(text, repeat ? schedule : undefined))
      for (const key of badges) {
        void pushNotification(badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description))
      }
      return true
    } catch (error) {
      notify(friendlyError(error))
      return false
    }
  }

  async function handleSnooze(stepId: string) {
    try {
      await snoozeStepToTomorrow(repo, stepId, today)
      reload()
      notify('Moved to tomorrow.', {
        label: 'Undo',
        run: async () => {
          try {
            await moveStepToToday(repo, stepId, today)
            reload()
            notify('Moved back to today.')
          } catch (error) {
            notify(friendlyError(error))
          }
        },
      })
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function runLeftoverAction(action: () => Promise<void>, message: string, undo?: NotifyAction) {
    setMovingLeftovers(true)
    try {
      await action()
      notify(message, undo)
    } catch (error) {
      notify(friendlyError(error))
    } finally {
      reload()
      setMovingLeftovers(false)
    }
  }

  const handleMoveLeftover = (id: string) =>
    runLeftoverAction(() => moveStepToToday(repo, id, today), 'Moved to today.')
  const handleMoveAllLeftovers = (ids: string[]) =>
    runLeftoverAction(() => moveStepsToToday(repo, ids, today), 'Moved to today.')
  const handleLetGoLeftover = (id: string) => {
    const step = leftovers.find((s) => s.id === id)
    return runLeftoverAction(() => removeTinyStep(repo, id), 'Let go. Fresh start.', {
      label: 'Undo',
      run: () => {
        if (step) return runLeftoverAction(() => restoreRemovedStep(repo, step), 'Step restored.')
      },
    })
  }

  async function handleCheerBuddy() {
    try {
      await repo.sendBuddyCheer(today)
      reload()
      notify('Cheer sent.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  return (
    <>
      <WeeklyRecapCard />

      {showChecklist && (
        <FirstChecklist
          hasGoal={hasGoals}
          hasFinishedStep={finishedDays.length > 0}
          onDismiss={() => {
            dismissFirstChecklist(userId)
            setChecklistOn(false)
          }}
        />
      )}

      {showCard && (
        <FirstRunCard
          pendingStepText={inFirstRun ? (nextStep?.text ?? null) : null}
          onPickStarter={handlePickStarter}
          hasGoals={hasGoals}
          onSkip={handleDismissCard}
          // "Close" only when the user reopened the guide by hand; otherwise it appeared on its own.
          skipLabel={inFirstRun || needsGuide ? 'Skip for now' : 'Close'}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p>
            <span className="font-semibold text-indigo-900">{streak}</span>{' '}
            {streak === 1 ? 'day' : 'days'} in a row
          </p>
          {finishedDays.length > 0 && (
            <p
              className="text-slate-500"
              title="A freeze covers a missed day automatically. You earn one back for every 7 days in a row, up to 2."
            >
              {streakInfo.freezesLeft} {streakInfo.freezesLeft === 1 ? 'freeze' : 'freezes'} left
            </p>
          )}
          <p>
            {doneCount}/{todaySteps.length} steps done today
          </p>
        </div>
        {!inFirstRun && (
          <button
            type="button"
            onClick={() => (showCard ? handleDismissCard() : setShowStarterIdeas(true))}
            aria-expanded={showCard}
            className={`${buttonSecondary} px-3 py-1 text-xs`}
          >
            {showCard ? 'Hide starter ideas' : '+ Starter ideas'}
          </button>
        )}
      </div>

      {showWelcomeBack && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-100">
          Welcome back. Your last run was {streakInfo.previousRun} days. Finish one tiny step to start the next.
        </p>
      )}

      {buddy && (
        <section aria-labelledby="today-buddy-heading" className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
          <div className="space-y-0.5">
            <h2 id="today-buddy-heading" className="text-sm font-semibold text-slate-900">
              Buddy: {buddy.buddyName}
            </h2>
            <p className="text-xs text-slate-600">
              {buddy.doneToday ? 'Finished a step today' : 'Not yet today'} · {buddy.activeDaysLast7} of 7 days active
            </p>
            {buddy.cheeredMeToday && (
              <p className="text-xs font-medium text-indigo-700">{buddy.buddyName} cheered you today.</p>
            )}
          </div>
          <button
            type="button"
            disabled={buddy.cheeredByMeToday}
            onClick={() => void handleCheerBuddy()}
            className={buddy.cheeredByMeToday ? buttonSecondary : buttonPrimary}
          >
            {buddy.cheeredByMeToday ? 'Cheered today' : 'Send cheer'}
          </button>
        </section>
      )}

      {boost ? (
        <BoostCard
          boost={boost}
          favorited={favorites.has(boost.id)}
          index={safeBoostIndex}
          total={dailyBoosts.length}
          onToggleFavorite={handleFavorite}
          onPrev={() => setBoostIndex((i) => Math.max(0, i - 1))}
          onNext={() => setBoostIndex((i) => Math.min(dailyBoosts.length - 1, i + 1))}
          onSelect={(i) => setBoostIndex(i)}
        />
      ) : (
        <p className={cardClass}>{data ? 'The boost library is empty right now.' : 'Loading today’s boost...'}</p>
      )}

      <CarryOverCard
        steps={leftovers}
        goalTitles={goalTitle}
        today={today}
        busy={movingLeftovers}
        onMove={handleMoveLeftover}
        onMoveAll={handleMoveAllLeftovers}
        onLetGo={handleLetGoLeftover}
      />

      <section aria-labelledby="steps-heading" className={`${cardClass} space-y-4`}>
        <h2 id="steps-heading" className="text-lg font-semibold text-slate-900">
          Today&apos;s tiny steps
        </h2>
        <p className="text-sm text-slate-600">Each step takes about five minutes. Small is the point.</p>

        {todaySteps.length === 0 && (
          <p className="text-sm text-slate-600">No steps yet. Add one below to get started.</p>
        )}

        <ul className="space-y-2">
          {todaySteps.map((step) => (
            <li
              key={step.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3"
            >
              <div className="min-w-0">
                <p className={step.completedAt ? 'text-slate-500 line-through' : 'text-slate-900'}>
                  {step.text}
                </p>
                <p className="text-xs text-slate-500">
                  {goalTitle.get(step.goalId)}
                  {step.repeatingId ? ' · Repeats daily' : ''}
                </p>
              </div>
              {step.completedAt ? (
                <span className="shrink-0 text-sm font-medium text-emerald-700">Done</span>
              ) : (
                <div className="flex shrink-0 items-center gap-2">
                  {!step.repeatingId && (
                    <button
                      type="button"
                      onClick={() => handleSnooze(step.id)}
                      className={`${buttonSecondary} px-3 py-1.5 text-xs`}
                      aria-label={`Move to tomorrow: ${step.text}`}
                    >
                      Tomorrow
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleComplete(step.id)}
                    className={buttonPrimary}
                    aria-label={`Mark done: ${step.text}`}
                  >
                    Done
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>

        {nextStep && (
          <JustStartTimer stepText={nextStep.text} onDone={() => handleComplete(nextStep.id)} />
        )}

        <div className="border-t border-slate-200 pt-4">
          <AddStepForm goals={goals} onAdd={handleAddStep} onSuggest={settings.stepIdeasEnabled ? suggestIdeas : undefined} />
        </div>
      </section>
    </>
  )
}
