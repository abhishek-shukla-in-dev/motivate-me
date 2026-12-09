import { useState, type FormEvent } from 'react'
import type { Goal } from '../data/types'
import { STEP_TEMPLATES, TINY_STEP_MINUTES } from '../data/stepTemplates'
import {
  ALL_WEEKDAYS,
  sameDays,
  WEEKDAY_FULL,
  WEEKDAY_SHORT,
  WEEKDAYS_ONLY,
  WEEKENDS_ONLY,
} from '../domain/repeatSchedule'
import type { Weekday } from '../lib/time'
import { buttonPrimary, buttonSecondary, inputClass } from './ui'

interface AddStepFormProps {
  goals: Goal[]
  /** When set, the step is added to this goal and no goal picker is shown. */
  fixedGoalId?: string
  /** Resolves true when the step was added, false when it failed (the parent shows the error). */
  onAdd: (goalId: string, text: string, repeat: boolean, daysOfWeek?: Weekday[]) => Promise<boolean>
  /** When set, the form offers AI step ideas for the chosen goal. */
  onSuggest?: (goalTitle: string) => Promise<string[]>
}

const PRESETS: ReadonlyArray<{ label: string; days: readonly Weekday[] }> = [
  { label: 'Every day', days: ALL_WEEKDAYS },
  { label: 'Weekdays', days: WEEKDAYS_ONLY },
  { label: 'Weekends', days: WEEKENDS_ONLY },
]

export function AddStepForm({ goals, fixedGoalId, onAdd, onSuggest }: AddStepFormProps) {
  // Only the user's explicit pick is stored. The goal actually used is derived,
  // so it stays valid when goals load after this form mounts or a goal is archived.
  const [pickedGoalId, setPickedGoalId] = useState('')
  const goalId = fixedGoalId ?? (goals.some((g) => g.id === pickedGoalId) ? pickedGoalId : (goals[0]?.id ?? ''))
  const goalTitle = goals.find((g) => g.id === goalId)?.title ?? ''
  const [text, setText] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [days, setDays] = useState<Weekday[]>([...ALL_WEEKDAYS])
  const [submitting, setSubmitting] = useState(false)
  // Ideas remember which goal they were made for, so switching goals hides them.
  const [ideas, setIdeas] = useState<{ goalTitle: string; steps: string[] } | null>(null)
  const [loadingIdeas, setLoadingIdeas] = useState(false)
  const [ideaError, setIdeaError] = useState<string | null>(null)

  function toggleDay(day: Weekday) {
    setDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev
        return prev.filter((d) => d !== day)
      }
      return [...prev, day].sort((a, b) => a - b)
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!goalId) return
    setSubmitting(true)
    try {
      // Keep what the user typed if adding failed, so they can retry.
      const ok = repeat ? await onAdd(goalId, text, true, days) : await onAdd(goalId, text, false)
      if (ok) {
        setText('')
        setRepeat(false)
        setDays([...ALL_WEEKDAYS])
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
        Repeat on a schedule
      </label>

      {repeat && (
        <div role="group" aria-label="Repeat schedule" className="space-y-2 rounded-xl bg-slate-50 p-3">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => {
              const active = sameDays(days, preset.days)
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDays([...preset.days])}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                    active
                      ? 'bg-indigo-600 text-white ring-indigo-600'
                      : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of week">
            {ALL_WEEKDAYS.map((day) => {
              const on = days.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  aria-label={WEEKDAY_FULL[day]}
                  onClick={() => toggleDay(day)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                    on
                      ? 'bg-indigo-600 text-white ring-indigo-600'
                      : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {WEEKDAY_SHORT[day]}
                </button>
              )
            })}
          </div>
        </div>
      )}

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
