import { useState } from 'react'
import type { ActivityLevel, HistoryDay } from '../domain/history'
import type { DayKey } from '../lib/time'

const LEVEL_CLASS: Record<ActivityLevel, string> = {
  0: 'bg-slate-100 ring-1 ring-slate-200',
  1: 'bg-indigo-200',
  2: 'bg-indigo-300',
  3: 'bg-indigo-500',
  4: 'bg-indigo-700',
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function formatCellDay(day: DayKey): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** What a screen reader says for a cell: "Dec 5: 2 steps, 1 check-in". */
function cellLabel(cell: HistoryDay): string {
  const parts: string[] = []
  if (cell.steps > 0) parts.push(plural(cell.steps, 'step', 'steps'))
  if (cell.checkins > 0) parts.push(plural(cell.checkins, 'check-in', 'check-ins'))
  return `${formatCellDay(cell.day)}: ${parts.length > 0 ? parts.join(', ') : 'no activity'}`
}

/**
 * A grid of weeks (one column each, Monday at the top) coloured by how much was done.
 * Days with activity are buttons; choosing one lists what was finished that day. Quiet
 * days are plain labelled cells, so a keyboard user only stops where there is something to see.
 */
export function ActivityHeatmap({ weeks }: { weeks: HistoryDay[][] }) {
  const [selectedDay, setSelectedDay] = useState<DayKey | null>(null)
  const selected = weeks.flat().find((cell) => cell.day === selectedDay) ?? null

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div aria-hidden="true" className="grid grid-rows-7 gap-1 pr-1 text-[10px] text-slate-600">
          {WEEKDAYS.map((name, i) => (
            <span key={name} className="flex h-5 items-center">
              {i % 2 === 0 ? name : ''}
            </span>
          ))}
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1">
          {weeks.flat().map((cell) => {
            if (cell.future) {
              return <span key={cell.day} aria-hidden="true" className="h-5 w-5" />
            }
            const base = `h-5 w-5 rounded-sm ${LEVEL_CLASS[cell.level]}`
            if (cell.level === 0) {
              return <span key={cell.day} role="img" aria-label={cellLabel(cell)} className={base} />
            }
            return (
              <button
                key={cell.day}
                type="button"
                aria-label={cellLabel(cell)}
                aria-pressed={selected?.day === cell.day}
                onClick={() => setSelectedDay(selected?.day === cell.day ? null : cell.day)}
                className={`${base} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                  selected?.day === cell.day ? 'ring-2 ring-slate-900' : ''
                }`}
              />
            )
          })}
        </div>
      </div>

      <div aria-hidden="true" className="flex items-center gap-1 text-xs text-slate-600">
        <span>Less</span>
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <span key={level} className={`h-3 w-3 rounded-sm ${LEVEL_CLASS[level]}`} />
        ))}
        <span>More</span>
      </div>

      {selected && (
        <div aria-live="polite" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-800">
          <p className="font-medium">{formatCellDay(selected.day)}</p>
          {selected.stepTexts.length > 0 && (
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {selected.stepTexts.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
          {selected.checkins > 0 && (
            <p className="mt-1 text-slate-600">{plural(selected.checkins, 'challenge check-in', 'challenge check-ins')}.</p>
          )}
        </div>
      )}
    </div>
  )
}
