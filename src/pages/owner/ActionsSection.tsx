import { useApp } from '../../app/appContext'
import { cardClass } from '../../components/ui'
import type { OwnerAction } from '../../data/owner'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'

const LABELS: Record<string, string> = {
  note_hide: 'Hid a wall note',
  note_show: 'Showed a wall note again',
  note_delete: 'Deleted a wall note',
  setting: 'Changed a switch',
  rename: 'Renamed an account',
  block: 'Blocked an account',
  unblock: 'Unblocked an account',
  export: 'Exported an account',
  delete: 'Deleted an account',
  boost_save: 'Saved a boost',
  boost_active: 'Retired or restored a boost',
  challenge_save: 'Saved a challenge',
  challenge_active: 'Retired or restored a challenge',
  announcement_create: 'Published an announcement',
  announcement_end: 'Ended an announcement',
  feedback_status: 'Updated a feedback status',
}

/**
 * The last 50 things the owner did from this page. Shows what changed and when.
 * It never holds the text of notes, feedback or announcements.
 */
export function ActionsSection() {
  const { repo, notify } = useApp()

  const { data } = useLoader<OwnerAction[]>(
    () => repo.owner.listRecentActions(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  return (
    <section aria-labelledby="actions-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="actions-heading" className="text-lg font-semibold text-slate-900">
          Recent owner actions
        </h2>
        <p className="text-sm text-slate-600">The last 50 changes made from this page, newest first.</p>
      </div>

      {data === undefined && <p className="text-sm text-slate-600">Loading...</p>}
      {data?.length === 0 && <p className="text-sm text-slate-600">Nothing yet.</p>}
      <ul className="divide-y divide-slate-100 text-sm">
        {data?.map((action, index) => (
          <li key={`${action.createdAt}-${index}`} className="py-2">
            <span className="text-slate-900">{describe(action)}</span>{' '}
            <span className="text-xs text-slate-500">{new Date(action.createdAt).toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function describe(action: OwnerAction): string {
  const label = LABELS[action.action] ?? action.action
  if (action.action === 'setting') {
    return `${label}: ${action.target ?? 'switch'} is now ${String(action.detail.value)}`
  }
  if (action.action === 'feedback_status') {
    return `${label} to ${String(action.detail.status)}`
  }
  return label
}
