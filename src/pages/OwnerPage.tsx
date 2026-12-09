import { useApp } from '../app/appContext'
import { cardClass } from '../components/ui'
import type { FriendActivity } from '../data/types'
import { daysBetween, type DayKey } from '../lib/time'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'
import { AccountsSection } from './owner/AccountsSection'
import { ActionsSection } from './owner/ActionsSection'
import { AnnouncementsSection } from './owner/AnnouncementsSection'
import { ContentSection } from './owner/ContentSection'
import { FeedbackSection } from './owner/FeedbackSection'
import { InsightsSection } from './owner/InsightsSection'
import { ModerationSection } from './owner/ModerationSection'
import { OwnerSection } from './owner/OwnerSection'
import { SettingsSection } from './owner/SettingsSection'

function lastActiveLabel(day: DayKey | null, today: DayKey): string {
  if (!day) return 'never finished a step'
  const ago = daysBetween(day, today)
  if (ago <= 0) return 'today'
  if (ago === 1) return 'yesterday'
  return `${ago} days ago`
}

/**
 * Owner only. The server refuses to return anything to other people, so this
 * page is just the view. Every section shows counts, names or the content users
 * posted publicly. It never shows goal or step text.
 *
 * Each area is a folding card. Friends starts open; the rest start closed.
 */
export function OwnerPage() {
  const { repo, today, notify } = useApp()

  const { data: friends } = useLoader<FriendActivity[] | null>(
    async () => {
      if (!(await repo.isOwner())) return null
      return repo.listFriendsActivity()
    },
    [repo],
    (error) => notify(friendlyError(error)),
  )

  if (friends === null) {
    return (
      <section className={cardClass}>
        <p className="text-slate-700">This page is only for the admin.</p>
      </section>
    )
  }
  if (friends === undefined) return <p className="text-center text-slate-600">Loading...</p>

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-indigo-900">Admin</h1>

      <OwnerSection title="Friends this week" defaultOpen>
        <p className="text-sm text-slate-600">
          Only you can see this. It shows display names and counts for the last 7 days. It never shows goal, step or
          note text.
        </p>
        {friends.length === 0 && <p className="text-sm text-slate-600">No other accounts yet.</p>}
        <ul className="divide-y divide-slate-100">
          {friends.map((friend) => (
            <li key={friend.displayName + friend.xp} className="py-3 text-sm">
              <p className="font-medium text-slate-900">{friend.displayName}</p>
              <p className="text-slate-600">
                Last active {lastActiveLabel(friend.lastActiveDay, today)} · {friend.stepsLast7} steps ·{' '}
                {friend.daysActiveLast7} of 7 days · {friend.xp} XP
              </p>
            </li>
          ))}
        </ul>
      </OwnerSection>

      <InsightsSection />
      <SettingsSection />
      <AnnouncementsSection />
      <ModerationSection />
      <AccountsSection />
      <ContentSection />
      <FeedbackSection />
      <ActionsSection />
    </div>
  )
}
