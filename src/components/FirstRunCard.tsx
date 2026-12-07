import type { StarterGoal } from '../data/starterGoals'
import { STARTER_GOALS } from '../data/starterGoals'
import { buttonPrimary, buttonSecondary, cardClass } from './ui'

interface FirstRunCardProps {
  /** The first step waiting for today, if a starter goal already exists. */
  pendingStepText: string | null
  /** True when the user already has a goal, so the card can point at the step form instead. */
  hasGoals?: boolean
  onPickStarter: (starter: StarterGoal) => void
  /** Ends onboarding ("Skip for now") or just hides the card ("Close"). */
  onSkip: () => void
  skipLabel?: string
}

/**
 * Shown to users who have not finished onboarding, to anyone with no goal or no
 * step (at every login), and to anyone who reopens starter ideas from Today. Asks them to pick a starter goal, then points them
 * at the two-minute step they just created.
 */
export function FirstRunCard({
  pendingStepText,
  hasGoals = false,
  onPickStarter,
  onSkip,
  skipLabel = 'Skip for now',
}: FirstRunCardProps) {
  if (pendingStepText) {
    return (
      <section aria-labelledby="first-run-heading" className={`${cardClass} space-y-3`}>
        <h2 id="first-run-heading" className="text-lg font-semibold text-slate-900">
          Your first win is ready
        </h2>
        <p className="text-slate-700">
          <span className="font-medium">“{pendingStepText}”</span> takes about two minutes. Finish it
          below and your first win is done.
        </p>
        <button type="button" onClick={onSkip} className={buttonSecondary}>
          {skipLabel}
        </button>
      </section>
    )
  }

  return (
    <section aria-labelledby="first-run-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="first-run-heading" className="text-lg font-semibold text-slate-900">
          Start with one small win
        </h2>
        <p className="text-sm text-slate-600">
          {hasGoals
            ? 'You have a goal but no step yet. Add a tiny step below, or pick a starter for a ready-made two-minute step.'
            : 'Pick a starter. You get one two-minute step for today, and finishing it counts.'}
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {STARTER_GOALS.map((starter) => (
          <li key={starter.title}>
            <button
              type="button"
              onClick={() => onPickStarter(starter)}
              className={`${buttonPrimary} w-full justify-start text-left`}
            >
              {starter.title}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onSkip} className={buttonSecondary}>
        {skipLabel}
      </button>
    </section>
  )
}
