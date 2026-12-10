import { useState, type FormEvent } from 'react'
import { buttonPrimary, buttonSecondary, cardClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { postCheerNote, reactToCheerNote, reportCheerNote } from '../domain/actions'
import { REACTION_KINDS, type ReactionKind } from '../data/types'
import { MAX_NOTE_LENGTH, MAX_NOTES_PER_DAY } from '../domain/moderation'
import { badgeEarnedNotification, wallPostedNotification } from '../domain/notifications'
import { BADGE_INFO } from '../domain/progress'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'

const REACTION_LABEL: Record<ReactionKind, string> = {
  heart: 'Heart',
  strong: 'Strong',
  thanks: 'Thanks',
}

export function WallPage() {
  const { repo, settings, today, refreshProfile, notify, pushNotification } = useApp()
  const [body, setBody] = useState('')
  const [reported, setReported] = useState<Set<string>>(new Set())

  const { data, reload } = useLoader(
    async () => {
      const [notes, postedToday] = await Promise.all([
        repo.listCheerNotes(),
        repo.countMyNotes(today),
      ])
      const mine = await repo.listMyReactions(notes.map((n) => n.id))
      return { notes, postedToday, mine: new Set(mine.map((r) => `${r.noteId}:${r.kind}`)) }
    },
    [repo, today],
    (error) => notify(friendlyError(error)),
  )

  const notes = data?.notes ?? []
  const postedToday = data?.postedToday ?? 0
  const mine = data?.mine ?? new Set<string>()
  const remaining = Math.max(0, MAX_NOTES_PER_DAY - postedToday)

  async function handlePost(event: FormEvent) {
    event.preventDefault()
    try {
      const hadFirstNote = (await repo.listBadges()).some((b) => b.key === 'first_note')
      await postCheerNote(repo, body, today)
      setBody('')
      reload()
      await refreshProfile()
      notify('Thanks for lifting someone up.')
      void pushNotification(wallPostedNotification())
      if (!hadFirstNote && (await repo.listBadges()).some((b) => b.key === 'first_note')) {
        void pushNotification(
          badgeEarnedNotification(BADGE_INFO.first_note.label, BADGE_INFO.first_note.description),
        )
      }
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleReact(id: string, kind: ReactionKind) {
    try {
      await reactToCheerNote(repo, id, kind)
      reload()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleReport(id: string) {
    try {
      await reportCheerNote(repo, id)
      setReported((prev) => new Set(prev).add(id))
      reload()
      notify('Thanks. We review reported notes.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  return (
    <>
      {settings.wallEnabled ? (
        <section aria-labelledby="post-heading" className={cardClass}>
          <h2 id="post-heading" className="text-lg font-semibold text-slate-900">
            Leave a note of encouragement
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Notes are anonymous. Keep them kind. {remaining} of {MAX_NOTES_PER_DAY} left today.
          </p>
          <form onSubmit={handlePost} className="mt-3 space-y-2">
            <label className="sr-only" htmlFor="note-body">
              Your note
            </label>
            <textarea
              id="note-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={MAX_NOTE_LENGTH}
              rows={3}
              placeholder="You are closer than you think."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-indigo-600"
            />
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500" aria-live="polite">
                {body.length}/{MAX_NOTE_LENGTH}
              </p>
              <button type="submit" disabled={!body.trim() || remaining === 0} className={buttonPrimary}>
                Post anonymously
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section aria-labelledby="post-heading" className={cardClass}>
          <h2 id="post-heading" className="text-lg font-semibold text-slate-900">
            The wall is resting
          </h2>
          <p className="mt-1 text-sm text-slate-600">New notes are paused for now. You can still read the wall.</p>
        </section>
      )}

      <section aria-labelledby="wall-heading" className="space-y-3">
        <h2 id="wall-heading" className="text-lg font-semibold text-slate-900">
          The wall
        </h2>
        {notes.length === 0 && <p className="text-sm text-slate-600">No notes yet. Be the first.</p>}
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className={`${cardClass} space-y-3`}>
              <div className="flex items-start justify-between gap-4">
                <p className="text-slate-800">&ldquo;{note.body}&rdquo;</p>
                <button
                  type="button"
                  onClick={() => handleReport(note.id)}
                  disabled={reported.has(note.id)}
                  className={`${buttonSecondary} shrink-0 px-3 py-1 text-xs`}
                  aria-label="Report this note"
                >
                  {reported.has(note.id) ? 'Reported' : 'Report'}
                </button>
              </div>
              <div role="group" aria-label="Reactions" className="flex flex-wrap gap-2">
                {REACTION_KINDS.map((kind) => {
                  const on = mine.has(`${note.id}:${kind}`)
                  const count = note.reactions[kind]
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={on}
                      onClick={() => handleReact(note.id, kind)}
                      className={`rounded-full px-3 py-1 text-xs ring-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                        on ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-800 ring-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {REACTION_LABEL[kind]}
                      {count > 0 && <span className="font-medium"> {count}</span>}
                    </button>
                  )
                })}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
