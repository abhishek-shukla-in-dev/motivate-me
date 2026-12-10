import type { Boost } from '../data/types'

interface BoostCardProps {
  boost: Boost
  favorited: boolean
  index: number
  total: number
  onToggleFavorite: () => void
  onPrev: () => void
  onNext: () => void
  onSelect: (index: number) => void
}

/** The Daily Boost card with an on-card favorite star and carousel controls. */
export function BoostCard({
  boost,
  favorited,
  index,
  total,
  onToggleFavorite,
  onPrev,
  onNext,
  onSelect,
}: BoostCardProps) {
  return (
    <section aria-labelledby="boost-heading">
      <div className="flex min-h-72 flex-col justify-between rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-6 text-white shadow-lg sm:min-h-80 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">Daily Boost</p>
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={favorited ? 'Remove from favorites' : 'Save to favorites'}
            aria-pressed={favorited}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              favorited ? 'text-amber-300' : 'text-indigo-100'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill={favorited ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
        </div>

        <div className="my-4 flex flex-1 flex-col justify-center">
          <p id="boost-heading" className="text-2xl font-semibold leading-snug sm:text-3xl">
            {boost.text}
          </p>
          <p className="mt-4 text-sm text-indigo-200">- {boost.author}</p>
        </div>

        {total > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-white/15 pt-4">
            <button
              type="button"
              onClick={onPrev}
              disabled={index <= 0}
              aria-label="Previous daily boost"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            <div className="flex items-center gap-2" role="group" aria-label="Daily boost pages">
              {Array.from({ length: total }, (_, i) => {
                const active = i === index
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onSelect(i)}
                    aria-label={`Show daily boost ${i + 1} of ${total}`}
                    aria-current={active ? 'true' : undefined}
                    className={`h-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active ? 'w-6 bg-white' : 'w-2.5 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                )
              })}
            </div>

            <button
              type="button"
              onClick={onNext}
              disabled={index >= total - 1}
              aria-label="Next daily boost"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
