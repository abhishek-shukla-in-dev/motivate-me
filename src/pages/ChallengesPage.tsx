import { useCallback, useEffect, useState } from 'react'
import { buttonPrimary, buttonSecondary, cardClass } from '../components/ui'
import { useApp } from '../app/appContext'
import {
  challengeDayNumber,
  checkInToChallenge,
  enrollInChallenge,
  syncChallenges,
} from '../domain/actions'
import type { Challenge, Checkin, Enrollment } from '../data/types'
import { friendlyError } from '../lib/errors'

export function ChallengesPage() {
  const { repo, today, refreshProfile, notify } = useApp()
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [checkins, setCheckins] = useState<Checkin[]>([])

  const load = useCallback(async () => {
    await syncChallenges(repo, today)
    const [c, e, ch] = await Promise.all([
      repo.listChallenges(),
      repo.listEnrollments(),
      repo.listCheckins(),
    ])
    setChallenges(c)
    setEnrollments(e)
    setCheckins(ch)
  }, [repo, today])

  useEffect(() => {
    load().catch((error: unknown) => notify(friendlyError(error)))
  }, [load, notify])

  async function run(action: () => Promise<unknown>, success?: string) {
    try {
      await action()
      await load()
      await refreshProfile()
      if (success) notify(success)
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  return (
    <>
      <p className="text-sm text-slate-700">
        Seven-day challenges. Check in once a day to earn XP. Finish all seven for a bonus.
      </p>

      {challenges.map((challenge) => {
        const active = enrollments.find(
          (e) => e.challengeId === challenge.id && e.status === 'active',
        )
        const completed = enrollments.some(
          (e) => e.challengeId === challenge.id && e.status === 'completed',
        )
        const done = active ? checkins.filter((c) => c.enrollmentId === active.id).length : 0
        const dayNumber = active ? challengeDayNumber(active.startDay, today) : 0
        const checkedInToday = active
          ? checkins.some((c) => c.enrollmentId === active.id && c.dayNumber === dayNumber)
          : false

        return (
          <section key={challenge.id} aria-labelledby={`ch-${challenge.id}`} className={`${cardClass} space-y-3`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id={`ch-${challenge.id}`} className="text-lg font-semibold text-slate-900">
                  {challenge.title}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{challenge.description}</p>
              </div>
              <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800">
                +{challenge.xpReward} XP
              </span>
            </div>

            {active ? (
              <div className="space-y-3">
                <div>
                  <p className="text-sm text-slate-700">
                    Day {Math.min(dayNumber, challenge.durationDays)} of {challenge.durationDays} · {done} check-ins
                  </p>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={challenge.durationDays}
                    aria-valuenow={done}
                    aria-label={`${challenge.title} progress`}
                  >
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${(done / challenge.durationDays) * 100}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={checkedInToday}
                  onClick={() => run(() => checkInToChallenge(repo, active.id, today), 'Checked in. +15 XP')}
                  className={buttonPrimary}
                >
                  {checkedInToday ? 'Checked in today' : 'Check in for today'}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    run(
                      () => enrollInChallenge(repo, challenge.id, today),
                      `Enrolled in ${challenge.title}. Day 1 starts today.`,
                    )
                  }
                  className={buttonPrimary}
                >
                  {completed ? 'Take it on again' : 'Join challenge'}
                </button>
                {completed && <span className="text-sm font-medium text-emerald-700">Completed</span>}
              </div>
            )}
          </section>
        )
      })}

      <div className={`${cardClass} text-sm text-slate-600`}>
        <p>
          A challenge runs for seven days from the day you join. Missed days cannot be made up, but you can
          join again any time for a fresh run.
        </p>
        <button type="button" onClick={() => void load()} className={`${buttonSecondary} mt-3`}>
          Refresh
        </button>
      </div>
    </>
  )
}
