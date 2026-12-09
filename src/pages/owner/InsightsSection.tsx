import { useApp } from '../../app/appContext'
import type { OwnerInsights } from '../../data/owner'
import { friendlyError } from '../../lib/errors'
import { formatDay } from '../../lib/time'
import { useLoader } from '../../lib/useLoader'
import { OwnerSection } from './OwnerSection'

/**
 * Aggregate-only trends for the app owner: weekly active users, challenge
 * completion rates, 30-day wall/reaction activity, and weekly AI usage/cost.
 */
export function InsightsSection() {
  const { repo, notify } = useApp()

  const { data: insights } = useLoader<OwnerInsights>(
    () => repo.owner.getInsights(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const maxSteps = Math.max(1, ...(insights?.weeklyActive.map((w) => w.stepsCompleted) ?? [1]))
  const wall = insights?.wallLast30d
  const totalReactions = wall
    ? wall.reactions.heart + wall.reactions.strong + wall.reactions.thanks
    : 0

  return (
    <OwnerSection title="Insights">
      <p className="text-sm text-slate-600">
        Aggregate counts only. Never shows emails, goal titles, step text, or wall note bodies.
      </p>

      {!insights ? (
        <p className="text-sm text-slate-500">Loading insights...</p>
      ) : (
        <div className="space-y-6">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Weekly active users (last 8 weeks)</h3>
            {insights.weeklyActive.length === 0 ? (
              <p className="text-sm text-slate-600">No weekly data yet.</p>
            ) : (
              <ul className="space-y-2">
                {insights.weeklyActive.map((week) => {
                  const pct = Math.round((week.stepsCompleted / maxSteps) * 100)
                  return (
                    <li key={week.weekStart} className="space-y-1 text-xs">
                      <div className="flex justify-between text-slate-700">
                        <span>Week of {formatDay(week.weekStart)}</span>
                        <span>
                          {week.activeUsers} {week.activeUsers === 1 ? 'person' : 'people'} ·{' '}
                          {week.stepsCompleted} {week.stepsCompleted === 1 ? 'step' : 'steps'}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Challenges</h3>
            {insights.challenges.length === 0 ? (
              <p className="text-sm text-slate-600">No challenges yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {insights.challenges.map((ch) => {
                  const rate = ch.totalRuns > 0 ? Math.round((ch.completedRuns / ch.totalRuns) * 100) : 0
                  return (
                    <li key={ch.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="font-medium text-slate-800">{ch.title}</span>
                      <span className="text-xs text-slate-600">
                        {ch.completedRuns}/{ch.totalRuns} completed ({rate}%) · {ch.activeRuns} active
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">Wall (last 30 days)</h3>
            <p className="text-sm text-slate-700">
              {wall?.notesPosted ?? 0} notes posted · {totalReactions} reactions (Heart{' '}
              {wall?.reactions.heart ?? 0}, Strong {wall?.reactions.strong ?? 0}, Thanks{' '}
              {wall?.reactions.thanks ?? 0})
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">AI ideas (last 4 weeks)</h3>
            {insights.aiLast30d.length === 0 ? (
              <p className="text-sm text-slate-600">No AI requests yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs text-slate-700">
                {insights.aiLast30d.map((w) => (
                  <li key={w.weekStart} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span>Week of {formatDay(w.weekStart)}</span>
                    <span>
                      {w.requests} requests · {w.errors} errors · ${w.estimatedUsd.toFixed(4)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </OwnerSection>
  )
}
