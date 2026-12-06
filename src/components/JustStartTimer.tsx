import { useEffect, useState } from 'react'
import { JUST_START_SECONDS, TINY_STEP_MINUTES } from '../data/stepTemplates'
import { buttonPrimary, buttonSecondary } from './ui'

interface JustStartTimerProps {
  stepText: string
  onDone: () => void
}

function format(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s}`
}

/** A two-minute countdown to get moving on the next unfinished step. */
export function JustStartTimer({ stepText, onDone }: JustStartTimerProps) {
  const [remaining, setRemaining] = useState(JUST_START_SECONDS)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (!running || remaining <= 0) return
    const timer = window.setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [running, remaining])

  const finished = remaining === 0

  return (
    <div className="rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-200">
      <p className="text-sm font-medium text-amber-900">Just start</p>
      <p className="mt-1 text-slate-800">{stepText}</p>
      <p className="mt-1 text-xs text-slate-600">
        Two minutes is all it takes. Your {TINY_STEP_MINUTES}-minute step can wait for the rest.
      </p>

      <p
        role="timer"
        aria-label={`Time remaining ${format(remaining)}`}
        className="my-4 text-center font-mono text-4xl font-semibold tabular-nums text-amber-900"
      >
        {format(remaining)}
      </p>

      <div className="flex flex-wrap justify-center gap-2">
        {!finished && (
          <button type="button" onClick={() => setRunning((r) => !r)} className={buttonPrimary}>
            {running ? 'Pause' : remaining === JUST_START_SECONDS ? 'Start 2 minutes' : 'Resume'}
          </button>
        )}
        {finished && (
          <button type="button" onClick={onDone} className={buttonPrimary}>
            Nice. Mark it done
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setRunning(false)
            setRemaining(JUST_START_SECONDS)
          }}
          className={buttonSecondary}
        >
          Reset
        </button>
      </div>
    </div>
  )
}
