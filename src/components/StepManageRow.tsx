import { useState } from 'react'
import type { TinyStep } from '../data/types'
import type { DayKey } from '../lib/time'
import { InlineTextEdit } from './InlineTextEdit'
import { buttonSecondary } from './ui'

interface StepManageRowProps {
  step: TinyStep
  today: DayKey
  onEdit: (stepId: string, text: string) => Promise<boolean>
  onDelete: (stepId: string) => void
  onMoveToToday: (stepId: string) => void
}

const smallButton = `${buttonSecondary} px-3 py-1 text-xs`

/**
 * One step in a goal's list. Unfinished steps can be edited, deleted and moved
 * to today. Finished steps are history, and a day's copy of a repeating step is
 * managed by stopping the repeat, so both are shown without actions.
 */
export function StepManageRow({ step, today, onEdit, onDelete, onMoveToToday }: StepManageRowProps) {
  const [editing, setEditing] = useState(false)
  const finished = step.completedAt !== null
  const repeats = Boolean(step.repeatingId)
  const manageable = !finished && !repeats

  if (editing) {
    return (
      <li className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <InlineTextEdit
          initial={step.text}
          label="Step text"
          maxLength={120}
          onCancel={() => setEditing(false)}
          onSave={async (text) => {
            const saved = await onEdit(step.id, text)
            if (saved) setEditing(false)
            return saved
          }}
        />
      </li>
    )
  }

  const status = finished ? 'Done' : step.scheduledFor === today ? 'Today' : step.scheduledFor

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
      <span className={finished ? 'min-w-0 text-slate-500 line-through' : 'min-w-0 text-slate-800'}>
        {step.text}
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">
          {status}
          {repeats ? ' · Repeats daily' : ''}
        </span>
        {manageable && (
          <>
            {step.scheduledFor !== today && (
              <button
                type="button"
                onClick={() => onMoveToToday(step.id)}
                className={smallButton}
                aria-label={`Move to today: ${step.text}`}
              >
                Move to today
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={smallButton}
              aria-label={`Edit: ${step.text}`}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(step.id)}
              className={smallButton}
              aria-label={`Delete: ${step.text}`}
            >
              Delete
            </button>
          </>
        )}
      </span>
    </li>
  )
}
