import { useRef } from 'react'
import { useApp } from '../app/appContext'
import { ActivityHeatmap } from '../components/ActivityHeatmap'
import { buttonSecondary, cardClass } from '../components/ui'
import { buildHistory, HISTORY_WEEKS } from '../domain/history'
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

function HistoryStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse rounded-xl bg-slate-50 p-3">
      <dt className="text-xs uppercase tracking-wide text-slate-600">{label}</dt>
      <dd className="text-2xl font-semibold text-slate-900">{value}</dd>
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

  const { data } = useLoader(
    async () => {
      const [steps, checkins, badges, enrollments, challenges, goals, archivedGoals] = await Promise.all([
        repo.listSteps(),
        repo.listCheckins(),
        repo.listBadges(),
        repo.listEnrollments(),
        repo.listChallenges(),
        repo.listGoals(),
        repo.listArchivedGoals(),
      ])
      return {
        recap: buildWeeklyRecap({
          today,
          timezone: profile.timezone,
          steps,
          checkins,
          badges,
          enrollments,
          challenges,
        }),
        history: buildHistory({ today, steps, checkins, goals, archivedGoals }),
      }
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

  if (!data) {
    return <p className={cardClass}>Putting your week together...</p>
  }
  const { recap, history } = data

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

      <section aria-labelledby="history-heading" className={`${cardClass} space-y-4`}>
        <h2 id="history-heading" className="text-lg font-semibold text-slate-900">
          Your history
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <HistoryStat label="Steps finished" value={history.stepsFinished} />
          <HistoryStat label="Active days" value={history.activeDays} />
          <HistoryStat label="Longest streak" value={history.longestStreak} />
          <HistoryStat label="Current streak" value={history.currentStreak} />
        </dl>
        <div>
          <h3 className="mb-2 text-sm font-medium text-slate-800">Last {HISTORY_WEEKS} weeks</h3>
          <ActivityHeatmap weeks={history.weeks} />
        </div>
        {history.goals.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium text-slate-800">Steps finished by goal</h3>
            <ul className="space-y-1 text-sm text-slate-800">
              {history.goals.map((goal) => (
                <li key={goal.goalId} className="flex justify-between gap-3">
                  <span>
                    {goal.title}
                    {goal.archived && <span className="text-slate-600"> (archived)</span>}
                  </span>
                  <span className="font-medium">{goal.stepsDone}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  )
}
