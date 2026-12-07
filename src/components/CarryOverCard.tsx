import type { TinyStep } from '../data/types'
import { agoLabel } from '../domain/carryOver'
import type { DayKey } from '../lib/time'
import { buttonPrimary, buttonSecondary, cardClass } from './ui'

/** How many leftover steps are listed at once. The rest appear as these are handled. */
const MAX_SHOWN = 5

interface CarryOverCardProps {
  steps: TinyStep[]
  goalTitles: ReadonlyMap<string, string>
  today: DayKey
  busy: boolean
  onMove: (stepId: string) => void
  onMoveAll: (stepIds: string[]) => void
  onLetGo: (stepId: string) => void
}

/** Offers unfinished steps from earlier days: bring them into today or let them go. */
export function CarryOverCard({
  steps,
  goalTitles,
  today,
  busy,
  onMove,
  onMoveAll,
  onLetGo,
}: CarryOverCardProps) {
  if (steps.length === 0) return null
  const shown = steps.slice(0, MAX_SHOWN)

  return (
    <section aria-labelledby="carry-over-heading" className={`${cardClass} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="carry-over-heading" className="text-lg font-semibold text-slate-900">
            From earlier
          </h2>
          <p className="text-sm text-slate-600">
            Not done yet? Bring a step into today, or let it go. Either is fine.
          </p>
        </div>
        {steps.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onMoveAll(shown.map((s) => s.id))}
            className={`${buttonSecondary} px-3 py-1 text-xs`}
          >
            Move {shown.length === steps.length ? 'all' : `these ${shown.length}`} to today
          </button>
        )}
      </div>

      <ul className="space-y-2">
        {shown.map((step) => (
          <li
            key={step.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 ring-1 ring-amber-100"
          >
            <div className="min-w-0">
              <p className="text-slate-900">{step.text}</p>
              <p className="text-xs text-slate-600">
                {goalTitles.get(step.goalId)} · {agoLabel(step.scheduledFor, today)}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onMove(step.id)}
                className={`${buttonPrimary} px-3 py-1 text-xs`}
                aria-label={`Move to today: ${step.text}`}
              >
                Move to today
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onLetGo(step.id)}
                className={`${buttonSecondary} px-3 py-1 text-xs`}
                aria-label={`Let go: ${step.text}`}
              >
                Let go
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
