import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../app/appContext'
import { buildWeeklyRecap, recapHeadline } from '../domain/recap'
import { dismissRecapCard, isRecapCardDismissed } from '../lib/recapCardDismissal'
import { weekStartMonday } from '../lib/time'
import { useLoader } from '../lib/useLoader'
import { buttonSecondary, cardClass } from './ui'

/**
 * Shown on Today on a person's first visit of the week: the last seven days at a glance,
 * with a link to the full recap. Hidden when there was no activity, and after the person
 * dismisses it for the week.
 */
export function WeeklyRecapCard() {
  const { repo, today, profile } = useApp()
  const weekStart = weekStartMonday(today)
  const [dismissedWeek, setDismissedWeek] = useState<string | null>(() =>
    isRecapCardDismissed(weekStart) ? weekStart : null,
  )
  const dismissed = dismissedWeek === weekStart || isRecapCardDismissed(weekStart)

  const { data: recap } = useLoader(
    async () => {
      const [steps, checkins, badges, enrollments, challenges] = await Promise.all([
        repo.listSteps(),
        repo.listCheckins(),
        repo.listBadges(),
        repo.listEnrollments(),
        repo.listChallenges(),
      ])
      return buildWeeklyRecap({
        today,
        timezone: profile.timezone,
        steps,
        checkins,
        badges,
        enrollments,
        challenges,
      })
    },
    [repo, today, profile.timezone],
    // Optional summary card: if loading fails, TodayPage already reports the error.
    () => {},
  )

  if (dismissed || !recap || recap.activeDays === 0) return null

  const steps = `${recap.stepsDone} tiny ${recap.stepsDone === 1 ? 'step' : 'steps'} finished`
  const days = `${recap.activeDays} active ${recap.activeDays === 1 ? 'day' : 'days'}`

  return (
    <section aria-labelledby="weekly-recap-card" className={`${cardClass} space-y-3`}>
      <div className="space-y-1">
        <h2 id="weekly-recap-card" className="text-lg font-semibold text-slate-900">
          Your last 7 days
        </h2>
        <p className="text-slate-800">{recapHeadline(recap)}</p>
        <p className="text-sm text-slate-600">
          {steps} · {days} · {recap.xpEarned} XP
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to="/recap" className={buttonSecondary}>
          See the full recap
        </Link>
        <button
          type="button"
          onClick={() => {
            dismissRecapCard(weekStart)
            setDismissedWeek(weekStart)
          }}
          className={buttonSecondary}
        >
          Dismiss
        </button>
      </div>
    </section>
  )
}
