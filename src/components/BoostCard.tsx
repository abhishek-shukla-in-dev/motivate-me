import type { Ref } from 'react'
import type { Boost } from '../data/types'
import { MAX_NEW_BOOSTS_PER_DAY } from '../domain/boost'
import { buttonPrimary, buttonSecondary } from './ui'

interface BoostCardProps {
  boost: Boost
  favorited: boolean
  pullsUsed: number
  cardRef?: Ref<HTMLDivElement>
  onToggleFavorite: () => void
  onNewOne: () => void
  onShare: () => void
}

/** The Daily Boost. `cardRef` is the element rendered into the shareable image. */
export function BoostCard({
  boost,
  favorited,
  pullsUsed,
  cardRef,
  onToggleFavorite,
  onNewOne,
  onShare,
}: BoostCardProps) {
  const pullsLeft = MAX_NEW_BOOSTS_PER_DAY - pullsUsed

  return (
    <section aria-labelledby="boost-heading" className="space-y-4">
      <div
        ref={cardRef}
        className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-8 text-white shadow-lg"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">Daily Boost</p>
        <p id="boost-heading" className="mt-4 text-2xl font-semibold leading-snug sm:text-3xl">
          {boost.text}
        </p>
        <p className="mt-6 text-sm text-indigo-200">- {boost.author}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorited}
          className={buttonSecondary}
        >
          {favorited ? 'Saved to favorites' : 'Save to favorites'}
        </button>
        <button type="button" onClick={onShare} className={buttonSecondary}>
          Share as image
        </button>
        <button
          type="button"
          onClick={onNewOne}
          disabled={pullsLeft <= 0}
          className={buttonPrimary}
        >
          New one {pullsLeft > 0 ? `(${pullsLeft} left today)` : '(none left today)'}
        </button>
      </div>
    </section>
  )
}
