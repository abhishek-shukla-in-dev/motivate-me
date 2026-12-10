import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../app/appContext'
import { useAuth } from '../auth/authContext'
import { dismissAnnouncement, loadDismissedAnnouncements } from '../lib/announcements'
import type { Announcement } from '../data/types'
import { NotificationBell } from './NotificationBell'
import { buttonSecondary } from './ui'

const NAV_ITEMS = [
  { to: '/', label: 'Today' },
  { to: '/goals', label: 'Goals' },
  { to: '/challenges', label: 'Challenges' },
  { to: '/recap', label: 'Recap' },
  { to: '/wall', label: 'Wall' },
  { to: '/favorites', label: 'Favorites' },
  { to: '/profile', label: 'Profile' },
]

export function Layout() {
  const { mode, signOut } = useAuth()
  const { repo } = useApp()
  const location = useLocation()
  const [isOwner, setIsOwner] = useState(false)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [dismissed, setDismissed] = useState<Set<number>>(() => loadDismissedAnnouncements())

  // The owner gets an extra "Admin" link. Anyone else sees nothing new.
  useEffect(() => {
    let active = true
    repo
      .isOwner()
      .then((value) => {
        if (active) setIsOwner(value)
      })
      .catch(() => {
        // Not the owner, or offline: no extra link.
      })
    return () => {
      active = false
    }
  }, [repo])

  // A banner for the newest live announcement the person has not dismissed.
  useEffect(() => {
    let active = true
    repo
      .listLiveAnnouncements()
      .then((list) => {
        if (active) setAnnouncements(list)
      })
      .catch(() => {
        // No banner if the announcement cannot load.
      })
    return () => {
      active = false
    }
  }, [repo])
  const banner = announcements.find((a) => !dismissed.has(a.id))

  const navItems = isOwner ? [...NAV_ITEMS, { to: '/owner', label: 'Admin' }] : NAV_ITEMS

  return (
    <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 text-slate-800">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      {banner && (
        <div role="status" className="mx-auto mt-4 max-w-2xl px-4">
          <div className="flex items-start justify-between gap-3 rounded-2xl bg-indigo-600 px-4 py-3 text-sm text-white shadow-sm">
            <p>{banner.body}</p>
            <button
              type="button"
              className="shrink-0 rounded-lg bg-white/15 px-2 py-1 font-medium hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
              onClick={() => setDismissed(dismissAnnouncement(banner.id))}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <header className="mx-auto max-w-2xl px-4 pt-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              to="/"
              className="block rounded text-xl font-semibold tracking-tight text-indigo-900 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              Motivate Me
            </Link>
            <p className="text-xs font-medium text-indigo-700">Tiny steps. Real progress.</p>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <Link to="/feedback" state={{ from: location.pathname }} className={buttonSecondary}>
              Feedback
            </Link>
            {mode === 'supabase' && (
              <button type="button" onClick={() => void signOut()} className={buttonSecondary}>
                Sign out
              </button>
            )}
          </div>
        </div>
        <nav aria-label="Main" className="mt-4 flex flex-wrap gap-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `rounded-full px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white/80 text-slate-700 ring-1 ring-slate-200 hover:bg-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-2xl space-y-6 px-4 pb-24 pt-6">
        <Outlet />
      </main>

      <footer className="mx-auto max-w-2xl px-4 pb-8 text-center text-xs text-slate-500">
        <NavLink to="/privacy" className="underline underline-offset-2 hover:text-slate-700">
          Privacy and data
        </NavLink>
      </footer>
    </div>
  )
}
