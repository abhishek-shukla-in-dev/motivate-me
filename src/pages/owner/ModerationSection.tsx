import { useApp } from '../../app/appContext'
import { OwnerSection } from './OwnerSection'
import { ConfirmButton } from '../../components/ConfirmButton'
import { buttonSecondary } from '../../components/ui'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

/**
 * Reported and hidden wall notes. The owner sees the note text, because it is
 * already public on the wall, and the author's display name. Nothing else.
 */
export function ModerationSection() {
  const { repo, notify } = useApp()

  const { data, reload } = useLoader(
    () => repo.owner.listReportedNotes(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const options = (success: string) => ({ success, notify, reload })

  return (
    <OwnerSection title="Wall moderation">
      <p className="text-sm text-slate-600">
          Reported and hidden notes. Hiding takes a note off the wall. Showing it again clears its reports.
        </p>

      {data === undefined && <p className="text-sm text-slate-600">Loading...</p>}
      {data?.length === 0 && <p className="text-sm text-slate-600">No reported or hidden notes.</p>}

      <ul className="space-y-3">
        {data?.map((note) => (
          <li key={note.id} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <p className="whitespace-pre-wrap text-slate-900">{note.body}</p>
            <p className="mt-1 text-xs text-slate-500">
              by {note.authorName} · {note.reportCount} {note.reportCount === 1 ? 'report' : 'reports'} ·{' '}
              {note.status === 'hidden' ? 'hidden' : 'visible'} · {new Date(note.createdAt).toLocaleDateString()}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {note.status === 'hidden' ? (
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() =>
                    runOwnerAction(() => repo.owner.setNoteStatus(note.id, 'visible'), options('Note is visible again.'))
                  }
                >
                  Show again
                </button>
              ) : (
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() =>
                    runOwnerAction(() => repo.owner.setNoteStatus(note.id, 'hidden'), options('Note is hidden.'))
                  }
                >
                  Hide note
                </button>
              )}
              <ConfirmButton
                label="Delete"
                confirmLabel="Yes, delete note"
                onConfirm={() => runOwnerAction(() => repo.owner.deleteNote(note.id), options('Note deleted.'))}
              />
            </div>
          </li>
        ))}
      </ul>
    </OwnerSection>
  )
}
