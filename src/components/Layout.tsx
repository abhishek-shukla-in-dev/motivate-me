import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../app/appContext'
import { useAuth } from '../auth/authContext'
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

  // The owner gets an extra "Friends" link. Anyone else sees nothing new.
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

  const navItems = isOwner ? [...NAV_ITEMS, { to: '/owner', label: 'Friends' }] : NAV_ITEMS

  return (
    <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 text-slate-800">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <header className="mx-auto max-w-2xl px-4 pt-6">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xl font-semibold tracking-tight text-indigo-900">Motivate Me</span>
          <div className="flex items-center gap-2">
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
