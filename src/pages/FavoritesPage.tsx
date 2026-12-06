import { useCallback, useEffect, useState } from 'react'
import { buttonSecondary, cardClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { toggleFavoriteBoost } from '../domain/actions'
import type { Boost } from '../data/types'
import { friendlyError } from '../lib/errors'

export function FavoritesPage() {
  const { repo, today, refreshProfile, notify } = useApp()
  const [favorites, setFavorites] = useState<Boost[]>([])

  const load = useCallback(async () => {
    const [boosts, ids] = await Promise.all([repo.listBoosts(), repo.listFavoriteIds()])
    const set = new Set(ids)
    setFavorites(boosts.filter((b) => set.has(b.id)))
  }, [repo])

  useEffect(() => {
    load().catch((error: unknown) => notify(friendlyError(error)))
  }, [load, notify])

  async function handleRemove(id: string) {
    try {
      await toggleFavoriteBoost(repo, id, today)
      await load()
      await refreshProfile()
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  if (favorites.length === 0) {
    return (
      <section className={cardClass}>
        <h2 className="text-lg font-semibold text-slate-900">Favorites</h2>
        <p className="mt-2 text-sm text-slate-600">
          Save a Daily Boost you love and it will show up here.
        </p>
      </section>
    )
  }

  return (
    <section aria-labelledby="fav-heading" className="space-y-3">
      <h2 id="fav-heading" className="text-lg font-semibold text-slate-900">
        Favorites
      </h2>
      <ul className="space-y-3">
        {favorites.map((boost) => (
          <li key={boost.id} className={`${cardClass} flex items-start justify-between gap-4`}>
            <p className="text-slate-800">{boost.text}</p>
            <button type="button" onClick={() => handleRemove(boost.id)} className={`${buttonSecondary} shrink-0 px-3 py-1 text-xs`}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
