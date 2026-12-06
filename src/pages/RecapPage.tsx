import { useRef } from 'react'
import { useApp } from '../app/appContext'
import { buttonSecondary, cardClass } from '../components/ui'
import { BADGE_INFO } from '../domain/progress'
import { buildWeeklyRecap, recapHeadline, type WeeklyRecap } from '../domain/recap'
import { friendlyError } from '../lib/errors'
import { shareElementAsImage } from '../lib/shareImage'
import { useLoader } from '../lib/useLoader'
import type { DayKey } from '../lib/time'

/** Formats a YYYY-MM-DD day as "Nov 30". UTC avoids shifting the date. */
function formatDay(day: DayKey): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-white/15 p-3">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-xs uppercase tracking-wide text-indigo-200">{label}</p>
    </div>
  )
}

function ComparisonLine({ recap }: { recap: WeeklyRecap }) {
  const { stepsDone, activeDays } = recap.previous
  return (
    <p className="text-sm text-slate-600">
      The seven days before: {stepsDone} tiny {stepsDone === 1 ? 'step' : 'steps'} across {activeDays}{' '}
      active {activeDays === 1 ? 'day' : 'days'}.
    </p>
  )
}

export function RecapPage() {
  const { repo, today, profile, notify } = useApp()
  const cardRef = useRef<HTMLDivElement>(null)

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
    (error) => notify(friendlyError(error)),
  )

  async function handleShare() {
    if (!cardRef.current) return
    try {
      const outcome = await shareElementAsImage(cardRef.current, 'weekly-recap.png', 'My week with Motivate Me')
      if (outcome === 'downloaded') notify('Image saved to your downloads.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  if (!recap) {
    return <p className={cardClass}>Putting your week together...</p>
  }

  return (
    <>
      <section aria-labelledby="recap-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="recap-heading" className="text-lg font-semibold text-slate-900">
            Your last 7 days
          </h2>
          <p className="text-sm text-slate-600">
            {formatDay(recap.startDay)} to {formatDay(recap.endDay)}
          </p>
        </div>

        <div
          ref={cardRef}
          className="space-y-5 rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-7 text-white shadow-lg"
        >
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">Weekly recap</p>
          <p className="text-xl font-semibold leading-snug sm:text-2xl">{recapHeadline(recap)}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Tiny steps" value={recap.stepsDone} />
            <Stat label="Active days" value={`${recap.activeDays}/7`} />
            <Stat label="XP earned" value={recap.xpEarned} />
            <Stat label="Day streak" value={recap.streak} />
          </div>
          <p className="text-xs text-indigo-200">Motivate Me</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleShare} className={buttonSecondary}>
            Share as image
          </button>
        </div>
        <ComparisonLine recap={recap} />
      </section>

      <section aria-labelledby="highlights-heading" className={`${cardClass} space-y-4`}>
        <h2 id="highlights-heading" className="text-lg font-semibold text-slate-900">
          Highlights
        </h2>
        {recap.challenges.length === 0 && recap.badges.length === 0 ? (
          <p className="text-sm text-slate-600">
            Challenge check-ins and new badges will show up here.
          </p>
        ) : (
          <ul className="space-y-3 text-sm text-slate-800">
            {recap.challenges.map((c) => (
              <li key={c.title}>
                {c.title}: checked in {c.checkins} {c.checkins === 1 ? 'time' : 'times'}
              </li>
            ))}
            {recap.badges.map((key) => (
              <li key={key}>
                New badge: <span className="font-medium">{BADGE_INFO[key].label}</span>. {BADGE_INFO[key].description}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
