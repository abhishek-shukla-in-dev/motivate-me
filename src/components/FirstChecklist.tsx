import { Link } from 'react-router-dom'
import { buttonSecondary, cardClass } from './ui'

interface FirstChecklistProps {
  hasGoal: boolean
  hasFinishedStep: boolean
  onDismiss: () => void
}

/** After the first tiny step: what is already done, and one optional next step. */
export function FirstChecklist({ hasGoal, hasFinishedStep, onDismiss }: FirstChecklistProps) {
  return (
    <section aria-labelledby="first-checklist-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="first-checklist-heading" className="text-lg font-semibold text-slate-900">
          You&apos;re underway
        </h2>
        <p className="text-sm text-slate-600">
          Two things get you started. The third is optional, whenever you want a little more structure.
        </p>
      </div>
      <ol className="space-y-2 text-sm text-slate-800">
        <Item done={hasGoal} label="Create a goal" />
        <Item done={hasFinishedStep} label="Finish one tiny step" />
        {hasFinishedStep && (
          <li className="rounded-xl bg-indigo-50 px-3 py-2 text-indigo-950">
            Optional next step:{' '}
            <Link to="/challenges" className="font-medium underline underline-offset-2">
              join a challenge
            </Link>{' '}
            or{' '}
            <Link to="/profile" className="font-medium underline underline-offset-2">
              pair with a buddy
            </Link>
            .
          </li>
        )}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onDismiss} className={buttonSecondary}>
          Got it
        </button>
        <Link to="/help" className="text-sm font-medium text-indigo-700 underline underline-offset-2">
          See the guide
        </Link>
      </div>
    </section>
  )
}

function Item({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold ${
          done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
        }`}
      >
        {done ? '✓' : ''}
      </span>
      <span className={done ? 'text-slate-700' : 'text-slate-900'}>{label}</span>
      <span className="sr-only">{done ? 'Done' : 'Not yet'}</span>
    </li>
  )
}
