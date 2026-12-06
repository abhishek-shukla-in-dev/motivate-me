import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AddStepForm } from '../components/AddStepForm'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { addTinyStep } from '../domain/actions'
import type { Goal, TinyStep } from '../data/types'
import { friendlyError } from '../lib/errors'

export function GoalsPage() {
  const { repo, today, refreshProfile, notify } = useApp()
  const [goals, setGoals] = useState<Goal[]>([])
  const [steps, setSteps] = useState<TinyStep[]>([])
  const [title, setTitle] = useState('')

  const load = useCallback(async () => {
    const [g, s] = await Promise.all([repo.listGoals(), repo.listSteps()])
    setGoals(g)
    setSteps(s)
  }, [repo])

  useEffect(() => {
    load().catch((error: unknown) => notify(friendlyError(error)))
  }, [load, notify])

  async function handleCreateGoal(event: FormEvent) {
    event.preventDefault()
    const clean = title.trim()
    if (!clean) return
    try {
      await repo.createGoal(clean.slice(0, 120))
      setTitle('')
      await load()
      notify('Goal created. Now add a tiny step.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleArchive(id: string) {
    try {
      await repo.archiveGoal(id)
      await load()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleAddStep(goalId: string, text: string) {
    try {
      await addTinyStep(repo, goalId, text, today)
      await load()
      await refreshProfile()
      notify('Step added for today.')
    } catch (error) {
      notify(friendlyError(error))
    }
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

      {goals.length === 0 && (
        <p className="text-center text-slate-600">No goals yet. Big things start with one small goal.</p>
      )}

      {goals.map((goal) => {
        const goalSteps = steps
          .filter((s) => s.goalId === goal.id)
          .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor))
        const done = goalSteps.filter((s) => s.completedAt).length

        return (
          <section key={goal.id} aria-labelledby={`goal-${goal.id}`} className={`${cardClass} space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id={`goal-${goal.id}`} className="text-lg font-semibold text-slate-900">
                  {goal.title}
                </h2>
                <p className="text-sm text-slate-600">
                  {done} of {goalSteps.length} steps done
                </p>
              </div>
              <button type="button" onClick={() => handleArchive(goal.id)} className={buttonSecondary}>
                Archive
              </button>
            </div>

            <AddStepForm goals={goals} fixedGoalId={goal.id} onAdd={handleAddStep} />

            <ul className="space-y-2">
              {goalSteps.slice(0, 15).map((step) => (
                <li
                  key={step.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                >
                  <span className={step.completedAt ? 'text-slate-500 line-through' : 'text-slate-800'}>
                    {step.text}
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {step.completedAt ? 'Done' : step.scheduledFor === today ? 'Today' : step.scheduledFor}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
