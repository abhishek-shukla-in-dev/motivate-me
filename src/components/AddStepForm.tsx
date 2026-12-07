import { useState, type FormEvent } from 'react'
import type { Goal } from '../data/types'
import { STEP_TEMPLATES, TINY_STEP_MINUTES } from '../data/stepTemplates'
import { buttonPrimary, buttonSecondary, inputClass } from './ui'

interface AddStepFormProps {
  goals: Goal[]
  /** When set, the step is added to this goal and no goal picker is shown. */
  fixedGoalId?: string
  /** Resolves true when the step was added, false when it failed (the parent shows the error). */
  onAdd: (goalId: string, text: string, repeat: boolean) => Promise<boolean>
  /** When set, the form offers AI step ideas for the chosen goal. */
  onSuggest?: (goalTitle: string) => Promise<string[]>
}

export function AddStepForm({ goals, fixedGoalId, onAdd, onSuggest }: AddStepFormProps) {
  // Only the user's explicit pick is stored. The goal actually used is derived,
  // so it stays valid when goals load after this form mounts or a goal is archived.
  const [pickedGoalId, setPickedGoalId] = useState('')
  const goalId = fixedGoalId ?? (goals.some((g) => g.id === pickedGoalId) ? pickedGoalId : (goals[0]?.id ?? ''))
  const goalTitle = goals.find((g) => g.id === goalId)?.title ?? ''
  const [text, setText] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  // Ideas remember which goal they were made for, so switching goals hides them.
  const [ideas, setIdeas] = useState<{ goalTitle: string; steps: string[] } | null>(null)
  const [loadingIdeas, setLoadingIdeas] = useState(false)
  const [ideaError, setIdeaError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!goalId) return
    setSubmitting(true)
    try {
      // Keep what the user typed if adding failed, so they can retry.
      if (await onAdd(goalId, text, repeat)) {
        setText('')
        setRepeat(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSuggest() {
    if (!onSuggest || !goalTitle) return
    setLoadingIdeas(true)
    setIdeaError(null)
    try {
      const steps = await onSuggest(goalTitle)
      setIdeas({ goalTitle, steps })
    } catch (error) {
      setIdeaError(error instanceof Error ? error.message : 'Step ideas are unavailable right now.')
    } finally {
      setLoadingIdeas(false)
    }
  }

  if (!fixedGoalId && goals.length === 0) {
    return <p className="text-sm text-slate-600">Create a goal first, then add tiny steps to it.</p>
  }

  const shownIdeas = ideas && ideas.goalTitle === goalTitle ? ideas.steps : []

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

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={repeat}
          onChange={(e) => setRepeat(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
        />
        Repeat every day
      </label>

      {onSuggest && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleSuggest}
            disabled={loadingIdeas || !goalTitle}
            className={`${buttonSecondary} px-3 py-1 text-xs`}
          >
            {loadingIdeas ? 'Thinking...' : 'Get step ideas'}
          </button>
          {ideaError && (
            <p role="status" className="text-xs text-rose-700">
              {ideaError}
            </p>
          )}
          {shownIdeas.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Suggested steps">
              {shownIdeas.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setText(step)}
                  className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  {step}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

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
