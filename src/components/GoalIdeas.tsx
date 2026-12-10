import { useState } from 'react'
import { GOAL_IDEAS, type GoalIdea } from '../data/goalIdeas'
import { freshGoalIdeas } from '../domain/goalIdeas'
import { buttonSecondary, cardClass } from './ui'

const PAGE_SIZE = 6
const UNAVAILABLE = 'Goal ideas are unavailable right now. Write your own goal above.'

interface GoalIdeasProps {
  /** Titles of the person's active goals. Ideas with these titles are hidden. */
  activeTitles: string[]
  /** Starts the goal with a first step for today. Resolves true when it worked. */
  onPick: (idea: GoalIdea) => Promise<boolean>
  /** When set, shows "Ideas for me", which asks Claude for new goals. */
  onAskAi?: (activeTitles: string[]) => Promise<GoalIdea[]>
}

/** Goal ideas under the New goal box. Picking one creates the goal with a two-minute first step. */
export function GoalIdeas({ activeTitles, onPick, onAskAi }: GoalIdeasProps) {
  const [aiIdeas, setAiIdeas] = useState<GoalIdea[]>([])
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE_SIZE)

  // Ideas from Claude come first. Curated ones skip any title Claude already gave.
  const fromAi = freshGoalIdeas(aiIdeas, activeTitles)
  const curated = freshGoalIdeas(GOAL_IDEAS, [...activeTitles, ...fromAi.map((i) => i.title)])
  const all = [...fromAi, ...curated]
  const visible = all.slice(0, shown)
  const remaining = all.length - visible.length

  async function pick(idea: GoalIdea) {
    setPicking(idea.title)
    try {
      await onPick(idea)
    } finally {
      setPicking(null)
    }
  }

  async function askForMore() {
    if (!onAskAi) return
    setAsking(true)
    setAskError(null)
    try {
      setAiIdeas(await onAskAi(activeTitles))
    } catch (error) {
      setAskError(error instanceof Error ? error.message : UNAVAILABLE)
    } finally {
      setAsking(false)
    }
  }

  return (
    <section aria-labelledby="goal-ideas-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="goal-ideas-heading" className="text-lg font-semibold text-slate-900">
          Need an idea?
        </h2>
        <p className="text-sm text-slate-600">
          Pick one to start it. You get the goal and a two-minute first step for today.
        </p>
      </div>

      {visible.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Goal ideas">
          {visible.map((idea) => (
            <li key={idea.title}>
              <button
                type="button"
                disabled={picking !== null}
                onClick={() => pick(idea)}
                className="w-full rounded-xl bg-white px-3 py-2 text-left ring-1 ring-slate-300 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                <span className="block text-sm font-medium text-slate-900">
                  {picking === idea.title ? 'Starting...' : idea.title}
                </span>
                <span className="block text-xs text-slate-600">First step: {idea.firstStep}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {(remaining > 0 || onAskAi) && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {remaining > 0 && (
              <button type="button" onClick={() => setShown((count) => count + PAGE_SIZE)} className={buttonSecondary}>
                Show More
              </button>
            )}
            {onAskAi && (
              <button type="button" onClick={askForMore} disabled={asking} className={buttonSecondary}>
                {asking ? 'Thinking...' : 'Ideas for me'}
              </button>
            )}
          </div>
          {askError && (
            <p role="status" className="text-xs text-rose-700">
              {askError}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
