import { useState } from 'react'
import { useApp } from '../../app/appContext'
import { cardClass, inputClass } from '../../components/ui'
import type { FeedbackStatus } from '../../data/types'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

const STATUSES: FeedbackStatus[] = ['new', 'reviewed', 'done']

/** Feedback from users, newest first, with a status the owner can move along. */
export function FeedbackSection() {
  const { repo, notify } = useApp()
  const [filter, setFilter] = useState<'all' | FeedbackStatus>('all')

  const { data, reload } = useLoader(
    () => repo.listFeedback(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const shown = data?.filter((item) => filter === 'all' || item.status === filter)

  return (
    <section aria-labelledby="feedback-list-heading" className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="feedback-list-heading" className="text-lg font-semibold text-slate-900">
          Feedback
        </h2>
        <select
          className={`${inputClass} w-auto`}
          value={filter}
          onChange={(event) => setFilter(event.target.value as 'all' | FeedbackStatus)}
          aria-label="Show feedback"
        >
          <option value="all">All</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status === 'new' ? 'New' : status === 'reviewed' ? 'Reviewed' : 'Done'}
            </option>
          ))}
        </select>
      </div>

      {shown?.length === 0 && <p className="text-sm text-slate-600">No feedback here.</p>}
      <ul className="space-y-3">
        {shown?.map((item) => (
          <li key={item.id} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                {item.displayName}
                {item.page ? ` · from ${item.page}` : ''} · {new Date(item.createdAt).toLocaleString()}
              </p>
              <select
                className={`${inputClass} w-auto py-1 text-xs`}
                value={item.status}
                aria-label={`Status for feedback from ${item.displayName}`}
                onChange={(event) =>
                  runOwnerAction(
                    () => repo.owner.setFeedbackStatus(item.id, event.target.value as FeedbackStatus),
                    { success: 'Status updated.', notify, reload },
                  )
                }
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status === 'new' ? 'New' : status === 'reviewed' ? 'Reviewed' : 'Done'}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-slate-800">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
