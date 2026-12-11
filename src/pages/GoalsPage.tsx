import { useState, type FormEvent } from 'react'
import { AddStepForm } from '../components/AddStepForm'
import { GoalIdeas } from '../components/GoalIdeas'
import { InlineTextEdit } from '../components/InlineTextEdit'
import { StepManageRow } from '../components/StepManageRow'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import { useApp, type NotifyAction } from '../app/appContext'
import type { GoalIdea } from '../data/goalIdeas'
import {
  addRepeatingStep,
  addTinyStep,
  editTinyStep,
  moveStepToToday,
  removeTinyStep,
  restoreRemovedStep,
  finishGoal,
  renameGoalTitle,
  setGoalTargetDay,
  startFirstWin,
} from '../domain/actions'
import { describeTarget } from '../domain/goalTarget'
import { BADGE_INFO } from '../domain/progress'
import {
  badgeEarnedNotification,
  goalAddedNotification,
  goalCompletedNotification,
  stepAddedNotification,
} from '../domain/notifications'
import { ALL_WEEKDAYS, formatRepeatSchedule } from '../domain/repeatSchedule'
import { friendlyError } from '../lib/errors'
import { askForGoalIdeas } from '../lib/goalIdeas'
import { suggestIdeas } from '../lib/stepIdeas'
import { useLoader } from '../lib/useLoader'
import type { BadgeKey, Goal, TinyStep } from '../data/types'
import { dayKeyFor, formatDay, type Weekday } from '../lib/time'

/** The day a goal was finished, as the person saw it: "Dec 7". */
function finishedOn(completedAt: string | null, timezone: string): string {
  return formatDay(dayKeyFor(new Date(completedAt ?? 0), timezone))
}

export function GoalsPage() {
  const { repo, settings, today, profile, refreshProfile, notify, pushNotification } = useApp()
  const [title, setTitle] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)

  const { data, reload } = useLoader(
    async () => {
      const [goals, archived, steps, repeating] = await Promise.all([
        repo.listGoals(),
        repo.listArchivedGoals(),
        repo.listSteps(),
        repo.listRepeatingSteps(),
      ])
      return { goals, archived, steps, repeating }
    },
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const goals = data?.goals ?? []
  const archived = (data?.archived ?? []).filter((g) => g.completedAt === null)
  const finished = (data?.archived ?? []).filter((g) => g.completedAt !== null)
  const steps = data?.steps ?? []
  const repeating = data?.repeating ?? []

  /** Runs a change, tells the user how it went, and refreshes the list. Returns whether it worked. */
  /** Removes a step and offers a few seconds to take it back. */
  function removeStepWithUndo(step: TinyStep) {
    return attempt(() => removeTinyStep(repo, step.id), 'Step removed.', {
      label: 'Undo',
      run: () => attempt(() => restoreRemovedStep(repo, step), 'Step restored.'),
    })
  }

  async function attempt(change: () => Promise<void>, success?: string, undo?: NotifyAction): Promise<boolean> {
    try {
      await change()
      reload()
      if (success) notify(success, undo)
      return true
    } catch (error) {
      notify(friendlyError(error))
      return false
    }
  }

  async function handleCreateGoal(event: FormEvent) {
    event.preventDefault()
    const clean = title.trim()
    if (!clean) return
    const goalTitle = clean.slice(0, 120)
    const created = await attempt(async () => {
      await repo.createGoal(goalTitle)
    }, 'Goal created. Now add a tiny step.')
    if (created) {
      setTitle('')
      void pushNotification(goalAddedNotification(goalTitle))
    }
  }

  /** Creates the goal with a two-minute first step for today. Resolves true when it worked. */
  async function handlePickIdea(idea: GoalIdea): Promise<boolean> {
    const ok = await attempt(async () => {
      await startFirstWin(repo, idea, today)
    }, 'Goal created with a first step for today.')
    if (ok) {
      void pushNotification(goalAddedNotification(idea.title))
      void pushNotification(stepAddedNotification(idea.firstStep))
    }
    return ok
  }

  function handleTarget(goalId: string, value: string) {
    return attempt(
      () => setGoalTargetDay(repo, goalId, value === '' ? null : value, today),
      value === '' ? 'Target day cleared.' : 'Target day saved.',
    )
  }

  /** Marks a goal done, says so warmly, and offers to take it back. */
  async function handleFinish(goal: Goal) {
    let badges: BadgeKey[] = []
    const worked = await attempt(async () => {
      badges = await finishGoal(repo, goal.id, today)
    })
    if (!worked) return
    const earned = badges.map((key) => BADGE_INFO[key].label)
    notify(earned.length > 0 ? `Goal done. You earned ${earned.join(', ')}!` : 'Goal done. Well finished.', {
      label: 'Undo',
      run: () => attempt(() => repo.restoreGoal(goal.id), 'Goal reopened.'),
    })
    void pushNotification(goalCompletedNotification(goal.title))
    for (const key of badges) {
      void pushNotification(badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description))
    }
  }

  async function handleAddStep(goalId: string, text: string, repeat: boolean, daysOfWeek?: Weekday[]) {
    const schedule = formatRepeatSchedule(daysOfWeek ?? ALL_WEEKDAYS)
    const repeatMessage =
      schedule === 'Every day'
        ? 'Step added. It will come back every day.'
        : `Step added. Repeats: ${schedule}.`
    let badges: BadgeKey[] = []
    const ok = await attempt(async () => {
      if (repeat) badges = await addRepeatingStep(repo, goalId, text, today, daysOfWeek)
      else await addTinyStep(repo, goalId, text, today)
      await refreshProfile()
    })
    if (!ok) return false
    const message = repeat ? repeatMessage : 'Step added for today.'
    const earned = badges.map((key) => BADGE_INFO[key].label)
    notify(earned.length > 0 ? `${message} You earned ${earned.join(', ')}!` : message)
    void pushNotification(stepAddedNotification(text, repeat ? schedule : undefined))
    for (const key of badges) {
      void pushNotification(badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description))
    }
    return ok
  }

  return (
    <>
      <section aria-labelledby="new-goal" className={cardClass}>
        <h2 id="new-goal" className="text-lg font-semibold text-slate-900">
          New goal
        </h2>
        <form onSubmit={handleCreateGoal} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="goal-title">
            Goal title
          </label>
          <input
            id="goal-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="For example: Finish the draft"
            maxLength={120}
            className={inputClass}
          />
          <button type="submit" disabled={!title.trim()} className={buttonPrimary}>
            Create goal
          </button>
        </form>
      </section>

      <GoalIdeas
        activeTitles={goals.map((g) => g.title)}
        onPick={handlePickIdea}
        onAskAi={settings.stepIdeasEnabled ? askForGoalIdeas : undefined}
      />

      {goals.length === 0 && (
        <p className="text-center text-slate-600">No goals yet. Big things start with one small goal.</p>
      )}

      {goals.map((goal) => {
        const goalSteps = steps
          .filter((s) => s.goalId === goal.id)
          .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))
        const done = goalSteps.filter((s) => s.completedAt).length
        const goalRepeats = repeating.filter((r) => r.goalId === goal.id)

        return (
          <section key={goal.id} aria-labelledby={`goal-${goal.id}`} className={`${cardClass} space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              {renamingId === goal.id ? (
                <InlineTextEdit
                  initial={goal.title}
                  label="Goal name"
                  maxLength={120}
                  onCancel={() => setRenamingId(null)}
                  onSave={async (text) => {
                    const saved = await attempt(() => renameGoalTitle(repo, goal.id, text), 'Goal renamed.')
                    if (saved) setRenamingId(null)
                    return saved
                  }}
                />
              ) : (
                <>
                  <div className="min-w-0">
                    <h2 id={`goal-${goal.id}`} className="text-lg font-semibold text-slate-900">
                      {goal.title}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {done} of {goalSteps.length} steps done
                      {goal.targetDay && `. ${describeTarget(goal.targetDay, today)}.`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setRenamingId(goal.id)}
                      className={buttonSecondary}
                      aria-label={`Rename goal: ${goal.title}`}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        attempt(() => repo.archiveGoal(goal.id), 'Goal archived. You can restore it below.', {
                          label: 'Undo',
                          run: () => attempt(() => repo.restoreGoal(goal.id), 'Goal restored.'),
                        })
                      }
                      className={buttonSecondary}
                      aria-label={`Archive goal: ${goal.title}`}
                    >
                      Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFinish(goal)}
                      className={buttonSecondary}
                      aria-label={`Mark done: ${goal.title}`}
                    >
                      Mark done
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <label htmlFor={`target-${goal.id}`}>Target date (optional)</label>
              <input
                id={`target-${goal.id}`}
                type="date"
                value={goal.targetDay ?? ''}
                min={today}
                onChange={(e) => handleTarget(goal.id, e.target.value)}
                className={`${inputClass} w-auto`}
              />
              {goal.targetDay && (
                <button
                  type="button"
                  onClick={() => handleTarget(goal.id, '')}
                  className={`${buttonSecondary} px-3 py-1 text-xs`}
                  aria-label={`Clear target date: ${goal.title}`}
                >
                  Clear
                </button>
              )}
            </div>

            <AddStepForm goals={goals} fixedGoalId={goal.id} onAdd={handleAddStep} onSuggest={settings.stepIdeasEnabled ? suggestIdeas : undefined} />

            {goalRepeats.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-slate-800">Repeating steps</h3>
                <ul className="space-y-2">
                  {goalRepeats.map((habit) => (
                    <li
                      key={habit.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 text-slate-800">
                        {habit.text}{' '}
                        <span className="text-xs text-slate-600">· {formatRepeatSchedule(habit.daysOfWeek)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          attempt(() => repo.deleteRepeatingStep(habit.id), 'Stopped repeating.')
                        }
                        className={`${buttonSecondary} px-3 py-1 text-xs`}
                        aria-label={`Stop repeating: ${habit.text}`}
                      >
                        Stop repeating
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <ul className="space-y-2">
              {goalSteps.slice(0, 15).map((step) => (
                <StepManageRow
                  key={step.id}
                  step={step}
                  today={today}
                  onEdit={(id, text) => attempt(() => editTinyStep(repo, id, text), 'Step updated.')}
                  onDelete={() => removeStepWithUndo(step)}
                  onMoveToToday={(id) => attempt(() => moveStepToToday(repo, id, today), 'Moved to today.')}
                />
              ))}
            </ul>
          </section>
        )
      })}

      {finished.length > 0 && (
        <details className={cardClass}>
          <summary className="cursor-pointer text-sm font-medium text-slate-800">
            Completed goals ({finished.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {finished.map((goal) => (
              <li
                key={goal.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm"
              >
                <span className="min-w-0 text-slate-800">
                  {goal.title}
                  <span className="text-slate-600">
                    {' '}
                    (finished {finishedOn(goal.completedAt, profile.timezone)})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => attempt(() => repo.restoreGoal(goal.id), 'Goal reopened.')}
                  className={`${buttonSecondary} px-3 py-1 text-xs`}
                  aria-label={`Reopen goal: ${goal.title}`}
                >
                  Reopen
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {archived.length > 0 && (
        <details className={cardClass}>
          <summary className="cursor-pointer text-sm font-medium text-slate-800">
            Archived goals ({archived.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {archived.map((goal) => (
              <li
                key={goal.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
              >
                <span className="min-w-0 text-slate-800">{goal.title}</span>
                <button
                  type="button"
                  onClick={() => attempt(() => repo.restoreGoal(goal.id), 'Goal restored.')}
                  className={`${buttonSecondary} px-3 py-1 text-xs`}
                  aria-label={`Restore goal: ${goal.title}`}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
