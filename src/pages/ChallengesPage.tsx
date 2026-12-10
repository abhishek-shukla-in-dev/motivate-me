import { useId, useState, type FormEvent } from 'react'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import { useApp } from '../app/appContext'
import type { BadgeKey, Challenge, Checkin, Enrollment } from '../data/types'
import {
  challengeDayNumber,
  checkInToChallenge,
  enrollInChallenge,
  MAX_ACTIVE_CHALLENGES,
  MAX_CHECKIN_NOTE_LENGTH,
  syncChallenges,
} from '../domain/actions'
import {
  badgeEarnedNotification,
  challengeCheckinNotification,
  challengeCompletedNotification,
  challengeJoinedNotification,
} from '../domain/notifications'
import { BADGE_INFO } from '../domain/progress'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'

/** How many challenges the "Choose a challenge" list shows at first, and adds each time. */
const PAGE_SIZE = 3

export function ChallengesPage() {
  const { repo, today, refreshProfile, notify, pushNotification } = useApp()
  const [shown, setShown] = useState(PAGE_SIZE)

  const { data, reload } = useLoader(
    async () => {
      await syncChallenges(repo, today)
      const [challenges, enrollments, checkins] = await Promise.all([
        repo.listChallenges(),
        repo.listEnrollments(),
        repo.listCheckins(),
      ])
      return { challenges, enrollments, checkins }
    },
    [repo, today],
    (error) => notify(friendlyError(error)),
  )

  /** Runs an action, then reloads. Returns whether it worked, so a form can stay open on failure. */
  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    try {
      await action()
      reload()
      await refreshProfile()
      if (success) notify(success)
      return true
    } catch (error) {
      notify(friendlyError(error))
      return false
    }
  }

  if (!data) return <p className="text-center text-slate-600">Loading...</p>

  const { challenges, enrollments, checkins } = data
  const activeRuns = enrollments.filter((e) => e.status === 'active')
  const activeIds = new Set(activeRuns.map((e) => e.challengeId))
  const full = activeRuns.length >= MAX_ACTIVE_CHALLENGES

  // Everything not currently running, in a steady order so the list does not shuffle.
  const available = challenges
    .filter((c) => !activeIds.has(c.id))
    .sort((a, b) => a.title.localeCompare(b.title))
  const visible = available.slice(0, shown)
  const remaining = available.length - visible.length

  return (
    <>
      <p className="text-sm text-slate-700">
        Challenges run for one to three weeks. Check in once a day to earn XP, and finish one for a bonus. You can be in up to{' '}
        {MAX_ACTIVE_CHALLENGES} at a time.
      </p>

      {activeRuns.length > 0 && (
        <section aria-labelledby="your-challenges" className="space-y-4">
          <h2 id="your-challenges" className="text-lg font-semibold text-slate-900">
            Your challenges ({activeRuns.length} of {MAX_ACTIVE_CHALLENGES})
          </h2>
          {activeRuns.map((enrollment) => {
            const challenge = challenges.find((c) => c.id === enrollment.challengeId)
            const challengeTitle = challenge?.title ?? 'Challenge'
            return (
              <ActiveRunCard
                key={enrollment.id}
                enrollment={enrollment}
                challenge={challenge}
                checkins={checkins}
                today={today}
                onCheckIn={async (note) => {
                  const mineCount = checkins.filter((c) => c.enrollmentId === enrollment.id).length
                  const dayNumber = challengeDayNumber(enrollment.startDay, today)
                  const willComplete = mineCount + 1 >= enrollment.durationDays
                  let earned: BadgeKey[] = []
                  const ok = await run(async () => {
                    earned = await checkInToChallenge(repo, enrollment.id, today, note)
                  }, 'Checked in. +15 XP')
                  if (ok) {
                    void pushNotification(
                      challengeCheckinNotification(challengeTitle, dayNumber, enrollment.durationDays),
                    )
                    if (willComplete) {
                      void pushNotification(challengeCompletedNotification(challengeTitle, enrollment.xpReward))
                    }
                    for (const key of earned) {
                      void pushNotification(
                        badgeEarnedNotification(BADGE_INFO[key].label, BADGE_INFO[key].description),
                      )
                    }
                  }
                  return ok
                }}
              />
            )
          })}
        </section>
      )}

      <section aria-labelledby="choose-challenge" className="space-y-4">
        <h2 id="choose-challenge" className="text-lg font-semibold text-slate-900">
          Choose a challenge
        </h2>
        {full && (
          <p role="status" className="text-sm text-slate-700">
            You are in {MAX_ACTIVE_CHALLENGES} challenges, the most at one time. Finish one to join another.
          </p>
        )}
        {available.length === 0 && (
          <p className="text-sm text-slate-600">You are in every challenge we have right now.</p>
        )}
        {visible.map((challenge) => {
          const completed = enrollments.some(
            (e) => e.challengeId === challenge.id && e.status === 'completed',
          )
          return (
            <section key={challenge.id} aria-labelledby={`ch-${challenge.id}`} className={`${cardClass} space-y-3`}>
              <ChallengeHeader challenge={challenge} headingId={`ch-${challenge.id}`} />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={full}
                  onClick={async () => {
                    const ok = await run(
                      () => enrollInChallenge(repo, challenge.id, today),
                      `Enrolled in ${challenge.title}. Day 1 starts today.`,
                    )
                    if (ok) void pushNotification(challengeJoinedNotification(challenge.title))
                  }}
                  className={buttonPrimary}
                >
                  {completed ? 'Take it on again' : 'Join challenge'}
                </button>
                {completed && <span className="text-sm font-medium text-emerald-700">Completed</span>}
              </div>
            </section>
          )
        })}
        {remaining > 0 && (
          <button type="button" onClick={() => setShown((count) => count + PAGE_SIZE)} className={buttonSecondary}>
            Show {Math.min(PAGE_SIZE, remaining)} more ({remaining} not shown)
          </button>
        )}
      </section>

      <div className={`${cardClass} text-sm text-slate-600`}>
        <p>
          A challenge runs for its full length from the day you join. Missed days cannot be made up, but you can join
          again any time for a fresh run.
        </p>
      </div>
    </>
  )
}

function ChallengeHeader({ challenge, headingId }: { challenge: Challenge; headingId: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 id={headingId} className="text-lg font-semibold text-slate-900">
          {challenge.title}
        </h3>
        <p className="mt-1 text-sm text-slate-600">{challenge.description}</p>
      </div>
      <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800">
        +{challenge.xpReward} XP
      </span>
    </div>
  )
}

interface ActiveRunCardProps {
  enrollment: Enrollment
  /** Missing when the challenge has been retired since this run began. The run still works. */
  challenge: Challenge | undefined
  checkins: Checkin[]
  today: string
  onCheckIn: (note: string) => Promise<boolean>
}

/** A run in progress: how far along it is, a check-in with an optional private note, and past notes. */
function ActiveRunCard({ enrollment, challenge, checkins, today, onCheckIn }: ActiveRunCardProps) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const noteId = useId()
  const headingId = `run-${enrollment.id}`

  const mine = checkins.filter((c) => c.enrollmentId === enrollment.id)
  const dayNumber = challengeDayNumber(enrollment.startDay, today)
  const checkedInToday = mine.some((c) => c.dayNumber === dayNumber)
  const notes = mine.filter((c) => c.note).sort((a, b) => b.dayNumber - a.dayNumber)
  const title = challenge?.title ?? 'A challenge that is no longer offered'

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    const ok = await onCheckIn(note)
    setSaving(false)
    if (ok) {
      setOpen(false)
      setNote('')
    }
  }

  return (
    <section aria-labelledby={headingId} className={`${cardClass} space-y-3`}>
      {challenge ? (
        <ChallengeHeader challenge={challenge} headingId={headingId} />
      ) : (
        <h3 id={headingId} className="text-lg font-semibold text-slate-900">
          {title}
        </h3>
      )}

      <div>
        <p className="text-sm text-slate-700">
          Day {Math.min(dayNumber, enrollment.durationDays)} of {enrollment.durationDays} · {mine.length} check-ins
        </p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={enrollment.durationDays}
          aria-valuenow={mine.length}
          aria-label={`${title} progress`}
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all"
            style={{ width: `${(mine.length / enrollment.durationDays) * 100}%` }}
          />
        </div>
      </div>

      {open && !checkedInToday ? (
        <form onSubmit={submit} className="space-y-2">
          <label htmlFor={noteId} className="block text-sm font-medium text-slate-800">
            Check-in note <span className="font-normal text-slate-500">(optional, only you can see it)</span>
          </label>
          <textarea
            id={noteId}
            rows={2}
            maxLength={MAX_CHECKIN_NOTE_LENGTH}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="How did it go?"
            className={`${inputClass} text-sm`}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving} className={buttonPrimary}>
              Check in
            </button>
            <button type="button" disabled={saving} onClick={() => setOpen(false)} className={buttonSecondary}>
              Cancel
            </button>
            <span className="text-xs text-slate-500">
              {note.length} / {MAX_CHECKIN_NOTE_LENGTH}
            </span>
          </div>
        </form>
      ) : (
        <button type="button" disabled={checkedInToday} onClick={() => setOpen(true)} className={buttonPrimary}>
          {checkedInToday ? 'Checked in today' : 'Check in for today'}
        </button>
      )}

      {notes.length > 0 && (
        <details className="text-sm text-slate-700">
          <summary className="cursor-pointer font-medium text-slate-800">
            Your check-in notes ({notes.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {notes.map((c) => (
              <li key={c.dayNumber}>
                <span className="font-medium">Day {c.dayNumber}:</span> {c.note}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
