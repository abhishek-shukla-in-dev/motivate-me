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
  renameGoalTitle,
  startFirstWin,
} from '../domain/actions'
import { friendlyError } from '../lib/errors'
import { askForGoalIdeas } from '../lib/goalIdeas'
import { suggestIdeas } from '../lib/stepIdeas'
import { useLoader } from '../lib/useLoader'
import type { TinyStep } from '../data/types'

export function GoalsPage() {
  const { repo, settings, today, refreshProfile, notify } = useApp()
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
  const archived = data?.archived ?? []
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
    const created = await attempt(async () => {
      await repo.createGoal(clean.slice(0, 120))
    }, 'Goal created. Now add a tiny step.')
    if (created) setTitle('')
  }

  /** Creates the goal with a two-minute first step for today. Resolves true when it worked. */
  function handlePickIdea(idea: GoalIdea): Promise<boolean> {
    return attempt(async () => {
      await startFirstWin(repo, idea, today)
    }, 'Goal created with a first step for today.')
  }

  function handleAddStep(goalId: string, text: string, repeat: boolean) {
    return attempt(async () => {
      if (repeat) await addRepeatingStep(repo, goalId, text, today)
      else await addTinyStep(repo, goalId, text, today)
      await refreshProfile()
    }, repeat ? 'Step added. It will come back every day.' : 'Step added for today.')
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
                  </div>
                </>
              )}
            </div>

            <AddStepForm goals={goals} fixedGoalId={goal.id} onAdd={handleAddStep} onSuggest={settings.stepIdeasEnabled ? suggestIdeas : undefined} />

            {goalRepeats.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-slate-800">Repeats every day</h3>
                <ul className="space-y-2">
                  {goalRepeats.map((habit) => (
                    <li
                      key={habit.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 text-slate-800">{habit.text}</span>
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
