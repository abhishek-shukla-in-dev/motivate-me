import { useState, type FormEvent } from 'react'
import { buttonPrimary, buttonSecondary, cardClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { postCheerNote, reactToCheerNote, reportCheerNote } from '../domain/actions'
import { MAX_NOTE_LENGTH, MAX_NOTES_PER_DAY } from '../domain/moderation'
import { badgeEarnedNotification, wallPostedNotification } from '../domain/notifications'
import { BADGE_INFO } from '../domain/progress'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'

export function WallPage() {
  const { repo, settings, today, refreshProfile, notify, pushNotification } = useApp()
  const [body, setBody] = useState('')
  const [reported, setReported] = useState<Set<string>>(new Set())

  const { data, reload } = useLoader(
    async () => {
      const [notes, postedToday, favoriteNoteIds] = await Promise.all([
        repo.listCheerNotes(),
        repo.countMyNotes(today),
        repo.listFavoriteNoteIds(),
      ])
      const mine = await repo.listMyReactions(notes.map((n) => n.id))
      return {
        notes,
        postedToday,
        mine: new Set(mine.map((r) => `${r.noteId}:${r.kind}`)),
        favoriteNotes: new Set(favoriteNoteIds),
      }
    },
    [repo, today],
    (error) => notify(friendlyError(error)),
  )

  const notes = data?.notes ?? []
  const postedToday = data?.postedToday ?? 0
  const mine = data?.mine ?? new Set<string>()
  const favoriteNotes = data?.favoriteNotes ?? new Set<string>()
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

  async function handleHeart(id: string) {
    try {
      await reactToCheerNote(repo, id, 'heart')
      reload()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleToggleFavorite(id: string) {
    try {
      const saved = await repo.toggleFavoriteNote(id)
      reload()
      notify(saved ? 'Saved to favorites.' : 'Removed from favorites.')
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
              <div role="group" aria-label="Reactions" className="flex flex-wrap items-center gap-2">
                {(() => {
                  const hearted = mine.has(`${note.id}:heart`)
                  const heartCount = note.reactions.heart
                  const starred = favoriteNotes.has(note.id)
                  return (
                    <>
                      <button
                        type="button"
                        aria-pressed={hearted}
                        aria-label={
                          heartCount > 0
                            ? `${hearted ? 'Remove heart' : 'Heart this note'} ${heartCount}`
                            : hearted
                              ? 'Remove heart'
                              : 'Heart this note'
                        }
                        title={hearted ? 'Remove heart' : 'Heart this note'}
                        onClick={() => handleHeart(note.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                          hearted
                            ? 'bg-rose-50 text-rose-600 ring-rose-300'
                            : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          fill={hearted ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-4 w-4"
                        >
                          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                        </svg>
                        {heartCount > 0 && <span className="font-medium">{heartCount}</span>}
                      </button>

                      <button
                        type="button"
                        aria-pressed={starred}
                        aria-label={starred ? 'Remove from favorites' : 'Save to favorites'}
                        title={starred ? 'Remove from favorites' : 'Save to favorites'}
                        onClick={() => handleToggleFavorite(note.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                          starred
                            ? 'bg-amber-50 text-amber-500 ring-amber-300'
                            : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          fill={starred ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-4 w-4"
                        >
                          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                        </svg>
                      </button>
                    </>
                  )
                })()}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
