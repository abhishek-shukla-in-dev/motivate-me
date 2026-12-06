import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BoostCard } from '../components/BoostCard'
import { AddStepForm } from '../components/AddStepForm'
import { JustStartTimer } from '../components/JustStartTimer'
import { cardClass, buttonPrimary } from '../components/ui'
import { useApp } from '../app/appContext'
import type { Boost, BadgeKey, Goal, TinyStep } from '../data/types'
import {
  addTinyStep,
  completeTinyStep,
  loadTodayBoost,
  requestNewBoost,
  toggleFavoriteBoost,
} from '../domain/actions'
import { BADGE_INFO } from '../domain/progress'
import { currentStreak } from '../domain/streaks'
import { friendlyError } from '../lib/errors'
import { shareElementAsImage } from '../lib/shareImage'

export function TodayPage() {
  const { repo, userId, today, refreshProfile, notify } = useApp()
  const [boost, setBoost] = useState<Boost | null>(null)
  const [pullsUsed, setPullsUsed] = useState(0)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [goals, setGoals] = useState<Goal[]>([])
  const [steps, setSteps] = useState<TinyStep[]>([])
  const cardRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const [nextBoost, offset, favoriteIds, nextGoals, nextSteps] = await Promise.all([
      loadTodayBoost(repo, userId, today),
      repo.getBoostOffset(today),
      repo.listFavoriteIds(),
      repo.listGoals(),
      repo.listSteps(),
    ])
    setBoost(nextBoost ?? null)
    setPullsUsed(offset)
    setFavorites(new Set(favoriteIds))
    setGoals(nextGoals)
    setSteps(nextSteps)
  }, [repo, userId, today])

  useEffect(() => {
    load().catch((error: unknown) => notify(friendlyError(error)))
  }, [load, notify])

  const streak = useMemo(
    () => currentStreak(steps.filter((s) => s.completedAt).map((s) => s.scheduledFor), today),
    [steps, today],
  )

  const goalTitle = useMemo(() => new Map(goals.map((g) => [g.id, g.title])), [goals])
  const todaySteps = steps.filter((s) => s.scheduledFor === today && goalTitle.has(s.goalId))
  const nextStep = todaySteps.find((s) => s.completedAt === null)
  const doneCount = todaySteps.filter((s) => s.completedAt).length

  function celebrate(keys: BadgeKey[]) {
    if (keys.length === 0) return
    notify(keys.map((k) => `You earned ${BADGE_INFO[k].label}!`).join(' '))
  }

  async function handleFavorite() {
    if (!boost) return
    try {
      const favorited = await toggleFavoriteBoost(repo, boost.id, today)
      setFavorites((prev) => {
        const next = new Set(prev)
        if (favorited) next.add(boost.id)
        else next.delete(boost.id)
        return next
      })
      await refreshProfile()
      notify(favorited ? 'Saved to your favorites.' : 'Removed from favorites.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleNewOne() {
    try {
      await requestNewBoost(repo, today)
      await load()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleShare() {
    if (!cardRef.current) return
    try {
      const outcome = await shareElementAsImage(cardRef.current, 'daily-boost.png', 'Daily Boost')
      if (outcome === 'downloaded') notify('Image saved to your downloads.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleComplete(stepId: string) {
    try {
      const earned = await completeTinyStep(repo, stepId, today)
      await load()
      await refreshProfile()
      notify('Nice work. +10 XP')
      celebrate(earned)
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleAddStep(goalId: string, text: string) {
    try {
      await addTinyStep(repo, goalId, text, today)
      await load()
      notify('Step added for today.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  return (
    <>
      <div className="flex items-center justify-between text-sm text-slate-700">
        <p>
          <span className="font-semibold text-indigo-900">{streak}</span>{' '}
          {streak === 1 ? 'day' : 'days'} in a row
        </p>
        <p>
          {doneCount}/{todaySteps.length} steps done today
        </p>
      </div>

      {boost ? (
        <BoostCard
          boost={boost}
          cardRef={cardRef}
          favorited={favorites.has(boost.id)}
          pullsUsed={pullsUsed}
          onToggleFavorite={handleFavorite}
          onNewOne={handleNewOne}
          onShare={handleShare}
        />
      ) : (
        <p className={cardClass}>The boost library is empty right now.</p>
      )}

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
                <p className="text-xs text-slate-500">{goalTitle.get(step.goalId)}</p>
              </div>
              {step.completedAt ? (
                <span className="shrink-0 text-sm font-medium text-emerald-700">Done</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleComplete(step.id)}
                  className={buttonPrimary}
                  aria-label={`Mark done: ${step.text}`}
                >
                  Done
                </button>
              )}
            </li>
          ))}
        </ul>

        {nextStep && (
          <JustStartTimer stepText={nextStep.text} onDone={() => handleComplete(nextStep.id)} />
        )}

        <div className="border-t border-slate-200 pt-4">
          <AddStepForm goals={goals} onAdd={handleAddStep} />
        </div>
      </section>
    </>
  )
}
