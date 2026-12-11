import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/authContext'
import { useApp } from '../app/appContext'
import { ConfirmButton } from '../components/ConfirmButton'
import { buttonDanger, buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import type { Badge, BadgeKey, BuddyInvite, BuddyStatus } from '../data/types'
import { boostThemes, MAX_BOOST_THEMES } from '../domain/boost'
import { saveBoostThemes, syncBadges } from '../domain/actions'
import { badgeEarnedNotification, profileUpdatedNotification } from '../domain/notifications'
import { BADGE_INFO, levelProgress } from '../domain/progress'
import { friendlyError } from '../lib/errors'
import { loadReminderSettings, saveReminderSettings, type ReminderSettings } from '../lib/reminders'
import { detectTimezone } from '../lib/time'

function BadgeIcon({ badgeKey, earned }: { badgeKey: BadgeKey; earned: boolean }) {
  const tone = earned ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200/80 text-slate-500'
  const common = {
    'aria-hidden': true as const,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-5 w-5',
  }

  let icon: React.ReactNode
  switch (badgeKey) {
    case 'first_step':
      icon = (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      )
      break
    case 'streak_3':
      icon = (
        <svg {...common}>
          <path d="M12 2c.5 3.5-2.5 5.5-2.5 9a4.5 4.5 0 0 0 9 0c0-2.5-1.5-4.5-2.5-6-.5 1.5-1.5 2-2.5 2 .5-2-.5-3.5-1.5-5z" />
          <path d="M8.5 14.5A4.5 4.5 0 0 0 12 20" />
        </svg>
      )
      break
    case 'challenge_complete':
      icon = (
        <svg {...common}>
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
      )
      break
    case 'first_note':
      icon = (
        <svg {...common}>
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      )
      break
    case 'collector':
      icon = (
        <svg {...common}>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      )
      break
    case 'goal_done':
      icon = (
        <svg {...common}>
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
          <line x1="4" y1="22" x2="4" y2="15" />
        </svg>
      )
      break
    case 'week_warrior':
      icon = (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      )
      break
    case 'habit_builder':
      icon = (
        <svg {...common}>
          <path d="M17 1l4 4-4 4" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <path d="M7 23l-4-4 4-4" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
      )
      break
    case 'better_together':
      icon = (
        <svg {...common}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )
      break
    case 'encourager':
      icon = (
        <svg {...common}>
          <path d="M3 11l18-5v12L3 14v-3z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      )
      break
    case 'goal_getter':
      icon = (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      )
      break
  }

  return (
    <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
      {icon}
    </span>
  )
}

export function ProfilePage() {
  const { repo, profile, today, refreshProfile, notify, pushNotification, refreshNotifications } = useApp()
  const { mode, userEmail, signOut } = useAuth()
  const [name, setName] = useState(profile.displayName)
  const [badges, setBadges] = useState<Badge[]>([])
  const [themes, setThemes] = useState<string[]>([])
  const [buddy, setBuddy] = useState<BuddyStatus | null>(null)
  const [invite, setInvite] = useState<BuddyInvite | null>(null)
  const [joinCode, setJoinCode] = useState('')
  const [buddyBusy, setBuddyBusy] = useState(false)
  const [reminder, setReminder] = useState<ReminderSettings>(() => loadReminderSettings())
  const [permission, setPermission] = useState<string>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )

  useEffect(() => {
    repo.listBadges().then(setBadges).catch((error: unknown) => notify(friendlyError(error)))
    repo.listBoosts().then((boosts) => setThemes(boostThemes(boosts))).catch((error: unknown) => notify(friendlyError(error)))
    repo.getMyBuddy(today).then(setBuddy).catch(() => {})
  }, [repo, today, notify])

  const earned = new Set<BadgeKey>(badges.map((b) => b.key))
  const { level, nextLevelXp, percent } = levelProgress(profile.xp)
  const deviceTz = detectTimezone()

  async function handleName(event: FormEvent) {
    event.preventDefault()
    const clean = name.trim()
    if (!clean) return
    const nextName = clean.slice(0, 40)
    try {
      await repo.updateProfile({ displayName: nextName })
      await refreshProfile()
      notify('Name updated.')
      void pushNotification(profileUpdatedNotification(`Display name set to ${nextName}.`))
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleTimezone() {
    try {
      await repo.updateProfile({ timezone: deviceTz })
      await refreshProfile()
      notify(`Timezone set to ${deviceTz}.`)
      void pushNotification(profileUpdatedNotification(`Timezone set to ${deviceTz}.`))
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleTheme(theme: string) {
    const chosen = profile.boostThemes
    const next = chosen.includes(theme) ? chosen.filter((t) => t !== theme) : [...chosen, theme]
    try {
      await saveBoostThemes(repo, next)
      await refreshProfile()
      notify(next.length === 0 ? 'Boost themes cleared.' : 'Boost themes saved. Today\'s boost may change.')
      void pushNotification(
        profileUpdatedNotification(next.length === 0 ? 'Boost themes cleared.' : `Boost themes: ${next.join(', ')}.`),
      )
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleReminderToggle(enabled: boolean) {
    if (enabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      setPermission(await Notification.requestPermission())
    }
    const next = { ...reminder, enabled }
    setReminder(next)
    saveReminderSettings(next)
    notify(enabled ? 'Daily reminder on. Keep this tab open to receive it.' : 'Daily reminder off.')
  }

  function handleReminderTime(time: string) {
    const next = { ...reminder, time, lastFiredDay: undefined }
    setReminder(next)
    saveReminderSettings(next)
  }

  async function handleDelete() {
    const confirmed = window.confirm(
      'Delete your account and all of your data? This cannot be undone.',
    )
    if (!confirmed) return
    try {
      await repo.deleteAccount()
      if (mode === 'supabase') {
        await signOut()
      } else {
        window.location.reload()
      }
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  async function handleCreateInvite() {
    setBuddyBusy(true)
    try {
      const created = await repo.createBuddyInvite()
      setInvite(created)
      notify('Invite code ready. Share it with one friend.')
    } catch (error) {
      notify(friendlyError(error))
    } finally {
      setBuddyBusy(false)
    }
  }

  async function handleAcceptInvite(event: FormEvent) {
    event.preventDefault()
    const clean = joinCode.trim()
    if (!clean) return
    setBuddyBusy(true)
    try {
      await repo.acceptBuddyInvite(clean)
      setJoinCode('')
      setInvite(null)
      setBuddy(await repo.getMyBuddy(today))
      const earned = await syncBadges(repo, today)
      if (earned.length > 0) setBadges(await repo.listBadges())
      for (const key of earned) {
        void pushNotification(badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description))
      }
      await refreshNotifications()
      notify(
        earned.length > 0
          ? `Paired with your accountability buddy. You earned ${earned.map((k) => BADGE_INFO[k].label).join(', ')}!`
          : 'Paired with your accountability buddy.',
      )
    } catch (error) {
      notify(friendlyError(error))
    } finally {
      setBuddyBusy(false)
    }
  }

  async function handleUnpair() {
    setBuddyBusy(true)
    try {
      await repo.unpairBuddy()
      setBuddy(null)
      setInvite(null)
      notify('Accountability buddy unpaired.')
    } catch (error) {
      notify(friendlyError(error))
    } finally {
      setBuddyBusy(false)
    }
  }

  return (
    <>
      <section aria-labelledby="progress-heading" className={`${cardClass} space-y-4`}>
        <h2 id="progress-heading" className="text-lg font-semibold text-slate-900">
          Your progress
        </h2>
        <p className="text-sm text-slate-700">
          Level <span className="font-semibold">{level}</span> · {profile.xp} XP (next level at {nextLevelXp})
        </p>
        <div
          className="h-3 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Progress to next level"
        >
          <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-600" style={{ width: `${percent}%` }} />
        </div>
      </section>

      <section aria-labelledby="badges-heading" className={cardClass}>
        <h2 id="badges-heading" className="text-lg font-semibold text-slate-900">
          Badges
        </h2>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(Object.keys(BADGE_INFO) as BadgeKey[]).map((key) => {
            const have = earned.has(key)
            return (
              <li
                key={key}
                className={`flex items-start gap-3 rounded-xl p-4 ring-1 ${have ? 'bg-emerald-50 ring-emerald-200' : 'bg-slate-50 ring-slate-200 opacity-70'}`}
              >
                <BadgeIcon badgeKey={key} earned={have} />
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {BADGE_INFO[key].label} {have ? '' : '(locked)'}
                  </p>
                  <p className="text-sm text-slate-600">{BADGE_INFO[key].description}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-labelledby="account-heading" className={`${cardClass} space-y-4`}>
        <h2 id="account-heading" className="text-lg font-semibold text-slate-900">
          Account
        </h2>

        <div className="space-y-1">
          <label htmlFor="account-email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="account-email"
            type="email"
            value={userEmail ?? 'Local mode (no email)'}
            readOnly
            aria-readonly="true"
            className={`${inputClass} cursor-default bg-slate-50 text-slate-600`}
          />
        </div>

        <form onSubmit={handleName} className="space-y-1">
          <label htmlFor="display-name" className="block text-sm font-medium text-slate-700">
            Name
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="display-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              className={inputClass}
            />
            <button type="submit" className={buttonSecondary}>
              Save
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700">
          <p>
            Timezone: <span className="font-medium">{profile.timezone}</span>
          </p>
          {profile.timezone !== deviceTz && (
            <button type="button" onClick={handleTimezone} className={buttonSecondary}>
              Use device timezone ({deviceTz})
            </button>
          )}
        </div>
      </section>

      {themes.length > 0 && (
        <section aria-labelledby="themes-heading" className={`${cardClass} space-y-3`}>
          <h2 id="themes-heading" className="text-lg font-semibold text-slate-900">
            Boost themes
          </h2>
          <p className="text-sm text-slate-600">
            Pick up to {MAX_BOOST_THEMES} themes and your daily boost will lean toward them. Leave them all off to see
            everything. Your boost for today can change when you change these.
          </p>
          <ul aria-label="Boost themes" className="flex flex-wrap gap-2">
            {themes.map((theme) => {
              const on = profile.boostThemes.includes(theme)
              const full = !on && profile.boostThemes.length >= MAX_BOOST_THEMES
              return (
                <li key={theme}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={full}
                    onClick={() => handleTheme(theme)}
                    className={`rounded-full px-3 py-1 text-sm capitalize ring-1 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                      on ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-800 ring-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {theme}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="buddy-heading" className={`${cardClass} space-y-3`}>
        <h2 id="buddy-heading" className="text-lg font-semibold text-slate-900">
          Accountability buddy
        </h2>
        <p className="text-sm text-slate-600">
          Pair 1:1 with one friend. You only see each other&apos;s name, whether a step was finished today,
          days active this week, and a one-tap cheer. Never goals, steps, or notes.
        </p>

        {buddy ? (
          <div className="space-y-3 rounded-xl bg-slate-50 p-3">
            <div>
              <p className="font-medium text-slate-900">Paired with {buddy.buddyName}</p>
              <p className="text-xs text-slate-600">
                {buddy.doneToday ? 'Finished a step today' : 'No step finished yet today'} ·{' '}
                {buddy.activeDaysLast7} of 7 days active
              </p>
            </div>
            <ConfirmButton label="Unpair buddy" confirmLabel="Yes, unpair" onConfirm={handleUnpair} disabled={buddyBusy} />
          </div>
        ) : mode === 'local' ? (
          <p className="text-xs text-slate-500">Sign in to pair with an accountability buddy.</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <button
                type="button"
                disabled={buddyBusy}
                onClick={() => void handleCreateInvite()}
                className={buttonSecondary}
              >
                {invite ? 'Generate a new code' : 'Create invite code'}
              </button>
              {invite && (
                <p className="rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
                  Your code: <code className="font-mono font-semibold tracking-wider">{invite.code}</code>{' '}
                  <span className="text-xs text-indigo-800">(valid for 48 hours)</span>
                </p>
              )}
            </div>

            <form onSubmit={handleAcceptInvite} className="flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="buddy-code">
                Friend&apos;s invite code
              </label>
              <input
                id="buddy-code"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter a friend's 8-character code"
                maxLength={12}
                className={inputClass}
              />
              <button type="submit" disabled={buddyBusy || !joinCode.trim()} className={buttonPrimary}>
                Pair up
              </button>
            </form>
          </div>
        )}
      </section>

      <section aria-labelledby="reminder-heading" className={`${cardClass} space-y-4`}>
        <h2 id="reminder-heading" className="text-lg font-semibold text-slate-900">
          Daily reminder
        </h2>
        <label className="flex items-center gap-3 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={reminder.enabled}
            onChange={(e) => void handleReminderToggle(e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          Remind me each day to take one tiny step
        </label>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="reminder-time" className="text-slate-700">
            Time
          </label>
          <input
            id="reminder-time"
            type="time"
            value={reminder.time}
            onChange={(e) => handleReminderTime(e.target.value)}
            className={`${inputClass} w-auto`}
          />
        </div>
        <p className="text-xs text-slate-500">
          Reminders appear while Motivate Me is open in a tab. Notification permission:{' '}
          {permission === 'unsupported' ? 'not supported in this browser' : permission}.
        </p>
      </section>

      <section aria-labelledby="danger-heading" className={`${cardClass} space-y-3`}>
        <h2 id="danger-heading" className="text-lg font-semibold text-slate-900">
          Your data
        </h2>
        <p className="text-sm text-slate-600">
          Read what we store in the <Link className="underline" to="/privacy">privacy notice</Link>.
        </p>
        <button type="button" onClick={handleDelete} className={buttonDanger}>
          Delete my account and data
        </button>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        {mode === 'supabase' && (
          <button type="button" onClick={() => void signOut()} className={buttonPrimary}>
            Sign out
          </button>
        )}
        <Link to="/feedback" state={{ from: '/profile' }} className={buttonSecondary}>
          Send Feedback
        </Link>
      </div>
    </>
  )
}
