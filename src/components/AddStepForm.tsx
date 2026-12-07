import { useState, type FormEvent } from 'react'
import type { Goal } from '../data/types'
import { STEP_TEMPLATES, TINY_STEP_MINUTES } from '../data/stepTemplates'
import { buttonPrimary, inputClass } from './ui'

interface AddStepFormProps {
  goals: Goal[]
  /** When set, the step is added to this goal and no goal picker is shown. */
  fixedGoalId?: string
  onAdd: (goalId: string, text: string) => Promise<void>
}

export function AddStepForm({ goals, fixedGoalId, onAdd }: AddStepFormProps) {
  // Only the user's explicit pick is stored. The goal actually used is derived,
  // so it stays valid when goals load after this form mounts or a goal is archived.
  const [pickedGoalId, setPickedGoalId] = useState('')
  const goalId = fixedGoalId ?? (goals.some((g) => g.id === pickedGoalId) ? pickedGoalId : (goals[0]?.id ?? ''))
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!goalId) return
    setSubmitting(true)
    try {
      await onAdd(goalId, text)
      setText('')
    } finally {
      setSubmitting(false)
    }
  }

  if (!fixedGoalId && goals.length === 0) {
    return <p className="text-sm text-slate-600">Create a goal first, then add tiny steps to it.</p>
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" aria-label="Add a tiny step">
      <div className="flex flex-col gap-2 sm:flex-row">
        {!fixedGoalId && (
          <label className="sr-only" htmlFor="step-goal">
            Goal
          </label>
        )}
        {!fixedGoalId && (
          <select
            id="step-goal"
            value={goalId}
            onChange={(e) => setPickedGoalId(e.target.value)}
            className={`${inputClass} sm:w-48`}
          >
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}
        <label className="sr-only" htmlFor="step-text">
          Tiny step, about {TINY_STEP_MINUTES} minutes
        </label>
        <input
          id="step-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`A ${TINY_STEP_MINUTES}-minute step`}
          maxLength={120}
          className={inputClass}
        />
        <button
          type="submit"
          disabled={submitting || text.trim().length === 0}
          className={`${buttonPrimary} shrink-0 whitespace-nowrap`}
        >
          Add for today
        </button>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Step ideas">
        {STEP_TEMPLATES.slice(0, 5).map((template) => (
          <button
            key={template}
            type="button"
            onClick={() => setText(template)}
            className="rounded-full bg-indigo-50 px-3 py-1 text-xs text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            {template}
          </button>
        ))}
      </div>
    </form>
  )
}
