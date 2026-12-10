import { buttonSecondary, cardClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { toggleFavoriteBoost } from '../domain/actions'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'

export function FavoritesPage() {
  const { repo, today, refreshProfile, notify } = useApp()

  const { data, reload } = useLoader(
    async () => {
      const [boosts, boostIds, notes, noteIds] = await Promise.all([
        repo.listBoosts(),
        repo.listFavoriteIds(),
        repo.listCheerNotes(),
        repo.listFavoriteNoteIds(),
      ])
      const savedBoosts = new Set(boostIds)
      const savedNotes = new Set(noteIds)
      return {
        boosts: boosts.filter((b) => savedBoosts.has(b.id)),
        notes: notes.filter((n) => savedNotes.has(n.id)),
      }
    },
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const favoriteBoosts = data?.boosts ?? []
  const favoriteNotes = data?.notes ?? []

  async function handleRemoveBoost(id: string) {
    try {
      await toggleFavoriteBoost(repo, id, today)
      reload()
      await refreshProfile()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleRemoveNote(id: string) {
    try {
      await repo.toggleFavoriteNote(id)
      reload()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  if (favoriteBoosts.length === 0 && favoriteNotes.length === 0) {
    return (
      <section className={cardClass}>
        <h2 className="text-lg font-semibold text-slate-900">Favorites</h2>
        <p className="mt-2 text-sm text-slate-600">
          Save a Daily Boost or Wall note you love and it will show up here.
        </p>
      </section>
    )
  }

  return (
    <section aria-labelledby="fav-heading" className="space-y-4">
      <h2 id="fav-heading" className="text-lg font-semibold text-slate-900">
        Favorites
      </h2>
      {favoriteBoosts.length > 0 && (
        <ul className="space-y-3">
          {favoriteBoosts.map((boost) => (
            <li key={boost.id} className={`${cardClass} flex items-start justify-between gap-4`}>
              <p className="text-slate-800">{boost.text}</p>
              <button
                type="button"
                onClick={() => handleRemoveBoost(boost.id)}
                className={`${buttonSecondary} shrink-0 px-3 py-1 text-xs`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {favoriteNotes.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-700">Wall notes</h3>
          <ul className="space-y-3">
            {favoriteNotes.map((note) => (
              <li key={note.id} className={`${cardClass} flex items-start justify-between gap-4`}>
                <p className="text-slate-800">&ldquo;{note.body}&rdquo;</p>
                <button
                  type="button"
                  onClick={() => handleRemoveNote(note.id)}
                  className={`${buttonSecondary} shrink-0 px-3 py-1 text-xs`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
