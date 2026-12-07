import { useState, type FormEvent } from 'react'
import { useApp } from '../../app/appContext'
import { ConfirmButton } from '../../components/ConfirmButton'
import { buttonPrimary, cardClass, inputClass } from '../../components/ui'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_BODY = 280

type Duration = 'open' | '1' | '3' | '7'

const DURATIONS: Array<{ value: Duration; label: string }> = [
  { value: 'open', label: 'Until I end it' },
  { value: '1', label: '1 day' },
  { value: '3', label: '3 days' },
  { value: '7', label: '7 days' },
]

function describeEnd(endsAt: string | null): string {
  return endsAt ? `until ${new Date(endsAt).toLocaleString()}` : 'until ended'
}

/**
 * One short banner for everyone signed in. People can dismiss it on their own
 * device. The owner can publish a new one or end the current one early.
 */
export function AnnouncementsSection() {
  const { repo, notify } = useApp()
  const [body, setBody] = useState('')
  const [duration, setDuration] = useState<Duration>('3')
  const [publishing, setPublishing] = useState(false)

  const { data, reload } = useLoader(
    () => repo.owner.listAnnouncements(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const options = (success: string) => ({ success, notify, reload })

  async function handlePublish(event: FormEvent) {
    event.preventDefault()
    const text = body.trim()
    if (!text) return
    const endsAt = duration === 'open' ? null : new Date(Date.now() + Number(duration) * DAY_MS).toISOString()
    setPublishing(true)
    try {
      const published = await runOwnerAction(
        () => repo.owner.createAnnouncement(text, endsAt),
        options('Announcement is live.'),
      )
      if (published) setBody('')
    } finally {
      setPublishing(false)
    }
  }

  return (
    <section aria-labelledby="announcements-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="announcements-heading" className="text-lg font-semibold text-slate-900">
          Announcements
        </h2>
        <p className="text-sm text-slate-600">
          A short banner for everyone signed in. Each person can dismiss it on their own device. Publishing a new one
          replaces nothing: the newest appears first.
        </p>
      </div>

      <form onSubmit={handlePublish} className="space-y-2">
        <label className="block space-y-1 text-sm text-slate-700">
          <span>Message (up to {MAX_BODY} characters)</span>
          <textarea
            className={inputClass}
            rows={2}
            maxLength={MAX_BODY}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-label="Announcement text"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={`${inputClass} w-auto`}
            value={duration}
            onChange={(event) => setDuration(event.target.value as Duration)}
            aria-label="Show for"
          >
            {DURATIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonPrimary} disabled={publishing || !body.trim()}>
            Publish
          </button>
        </div>
      </form>

      {data?.length === 0 && <p className="text-sm text-slate-600">No announcements yet.</p>}
      <ul className="divide-y divide-slate-100">
        {data?.map((announcement) => (
          <li key={announcement.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="text-slate-900">{announcement.body}</p>
              <p className="mt-1 text-xs text-slate-500">
                {announcement.live ? `Live ${describeEnd(announcement.endsAt)}` : 'Ended'} · started{' '}
                {new Date(announcement.startsAt).toLocaleString()}
              </p>
            </div>
            {announcement.live && (
              <ConfirmButton
                label="End now"
                confirmLabel="Yes, end it"
                onConfirm={() =>
                  runOwnerAction(() => repo.owner.endAnnouncement(announcement.id), options('Announcement ended.'))
                }
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
