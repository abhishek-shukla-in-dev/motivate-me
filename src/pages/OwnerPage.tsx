import { useApp } from '../app/appContext'
import { cardClass } from '../components/ui'
import type { FeedbackItem, FriendActivity } from '../data/types'
import { daysBetween, type DayKey } from '../lib/time'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'

interface OwnerData {
  friends: FriendActivity[]
  feedback: FeedbackItem[]
}

function lastActiveLabel(day: DayKey | null, today: DayKey): string {
  if (!day) return 'never finished a step'
  const ago = daysBetween(day, today)
  if (ago <= 0) return 'today'
  if (ago === 1) return 'yesterday'
  return `${ago} days ago`
}

/**
 * Owner only. The server refuses to return anything to other people, so this
 * page is just the view. It shows counts and display names. It never shows
 * goal, step or note text.
 */
export function OwnerPage() {
  const { repo, today, notify } = useApp()

  const { data } = useLoader<OwnerData | null>(
    async () => {
      if (!(await repo.isOwner())) return null
      const [friends, feedback] = await Promise.all([repo.listFriendsActivity(), repo.listFeedback()])
      return { friends, feedback }
    },
    [repo],
    (error) => notify(friendlyError(error)),
  )

  if (data === null) {
    return (
      <section className={cardClass}>
        <p className="text-slate-700">This page is only for the app owner.</p>
      </section>
    )
  }
  if (data === undefined) return <p className="text-center text-slate-600">Loading...</p>

  return (
    <>
      <section aria-labelledby="friends-heading" className={`${cardClass} space-y-4`}>
        <div className="space-y-1">
          <h1 id="friends-heading" className="text-xl font-semibold text-slate-900">
            Friends this week
          </h1>
          <p className="text-sm text-slate-600">
            Only you can see this. It shows display names and counts for the last 7 days. It never shows goal,
            step or note text.
          </p>
        </div>
        {data.friends.length === 0 && <p className="text-sm text-slate-600">No other accounts yet.</p>}
        <ul className="divide-y divide-slate-100">
          {data.friends.map((friend) => (
            <li key={friend.displayName + friend.xp} className="py-3 text-sm">
              <p className="font-medium text-slate-900">{friend.displayName}</p>
              <p className="text-slate-600">
                Last active {lastActiveLabel(friend.lastActiveDay, today)} · {friend.stepsLast7} steps ·{' '}
                {friend.daysActiveLast7} of 7 days · {friend.xp} XP
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="feedback-list-heading" className={`${cardClass} space-y-4`}>
        <h2 id="feedback-list-heading" className="text-lg font-semibold text-slate-900">
          Feedback
        </h2>
        {data.feedback.length === 0 && <p className="text-sm text-slate-600">No feedback yet.</p>}
        <ul className="space-y-3">
          {data.feedback.map((item) => (
            <li key={item.createdAt + item.body} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <p className="text-xs text-slate-500">
                {item.displayName}
                {item.page ? ` · from ${item.page}` : ''} · {new Date(item.createdAt).toLocaleString()}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-slate-800">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
