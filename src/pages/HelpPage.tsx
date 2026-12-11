import { useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonSecondary, cardClass, inputClass } from '../components/ui'

interface FeatureGuide {
  id: string
  title: string
  route: string
  routeLabel: string
  summary: string
  points: string[]
}

interface UseCase {
  title: string
  steps: string
  route: string
  routeLabel: string
}

interface FaqItem {
  question: string
  answer: string
}

const FEATURES: FeatureGuide[] = [
  {
    id: 'today',
    title: 'Today',
    route: '/',
    routeLabel: 'Open Today',
    summary: 'Your calm daily home base for momentum without overwhelm.',
    points: [
      'Daily Boost: Browse 3 curated boosts each day using the arrows or dots, and tap the star icon to save favorites.',
      'Tiny Steps & Snooze: Focus on 5-minute steps scheduled for today. Mark Done (+10 XP) or tap Tomorrow (with Undo) to reschedule non-repeating steps.',
      'Just Start 2-Minute Timer: Start a 2-minute countdown on your next unfinished step to get past inertia, then mark it done right from the timer.',
      'Carry-Over Steps: Unfinished steps from earlier days appear in a calm review card so you can move them to today or let them go cleanly (with Undo).',
      'Streaks & Automatic Freezes: Consecutive active days build your streak. You start with 2 automatic freezes that cover missed days, and earn 1 freeze back every 7 days in a row (up to 2).',
      'Starter Ideas & Buddy Card: Reopen quick starter goals anytime, or send your paired accountability buddy a one-tap cheer.',
    ],
  },
  {
    id: 'goals',
    title: 'Goals & AI Ideas',
    route: '/goals',
    routeLabel: 'Open Goals',
    summary: 'Break bigger intentions into small, repeatable actions.',
    points: [
      'Goal Management: Create, rename, archive, reopen, or mark goals done, and optionally set a target date.',
      'Repeating Steps: Schedule steps to repeat every day or on chosen days of the week. Stopping a repeat keeps your completed history intact.',
      'Curated Goal Ideas: Browse built-in goal ideas with Show More and pick any idea to create the goal plus a two-minute first step for today.',
      'AI-Powered Ideas: Tap Ideas for me (for new goals) or Get step ideas (for breaking down a goal). Up to 10 AI requests per day; only goal titles are sent.',
    ],
  },
  {
    id: 'challenges',
    title: 'Challenges',
    route: '/challenges',
    routeLabel: 'Open Challenges',
    summary: 'Structured 1 to 3 week runs to build consistency.',
    points: [
      'Join up to 3 active challenges at the same time.',
      'Check in once per day (+15 XP) and optionally attach a private note only you can read.',
      'Finish a challenge to earn its completion XP bonus and unlock the Challenger badge. You can retake any challenge anytime.',
    ],
  },
  {
    id: 'recap',
    title: 'Recap & History',
    route: '/recap',
    routeLabel: 'Open Recap',
    summary: 'Reflect on your momentum over the last week and the last 12 weeks.',
    points: [
      'Weekly Recap Card: See tiny steps finished, active days out of 7, XP earned, and current streak compared with the prior 7 days.',
      'Highlights: Review challenge check-ins and newly earned badges from the past week.',
      '12-Week Activity Heatmap & Totals: Track all-time steps finished, active days, longest streak, and per-goal completion counts.',
    ],
  },
  {
    id: 'wall',
    title: 'Wall & Favorites',
    route: '/wall',
    routeLabel: 'Open Wall',
    summary: 'Give and receive anonymous encouragement, and keep what resonates.',
    points: [
      'Anonymous Notes: Post up to 3 short encouragement notes per day (up to 140 characters each).',
      'Heart & Star: Tap the heart icon to encourage the author anonymously, or tap the star icon to save a note to your private Favorites.',
      'Favorites Page: Revisit every Daily Boost and Wall note you have starred in one place, and remove items anytime.',
      'Community Care: Report unhelpful notes with one tap; notes with multiple reports are hidden for review.',
    ],
  },
  {
    id: 'progress',
    title: 'XP, Levels & Badges',
    route: '/profile',
    routeLabel: 'View Progress',
    summary: 'Gentle gamification that rewards showing up.',
    points: [
      'Earn +10 XP for each tiny step completed, +15 XP for each daily challenge check-in, plus bonus XP when finishing a challenge. Your total XP is always visible in the header.',
      'Levels scale smoothly with your total XP (Level 1 at 0 XP, Level 2 at 50 XP, Level 3 at 200 XP, and so on).',
      '11 Badges to unlock: First Step, On a Roll (3-day streak), Week Warrior (7-day streak), Challenger (finish a challenge), Cheerleader (first wall note), Encourager (5 wall notes), Collector (favorite 5 boosts), Finisher (mark a goal done), Goal Getter (3 goals done), Habit Builder (set up a repeating step), and Better Together (pair with a buddy).',
    ],
  },
  {
    id: 'account',
    title: 'Buddy, Reminders, Notifications & Account',
    route: '/profile',
    routeLabel: 'Open Profile',
    summary: 'Stay supported while keeping full control over your privacy.',
    points: [
      '1:1 Accountability Buddy: Share an 8-character invite code (valid 48 hours) with one friend. You only see each other’s display name, whether a step was finished today, active days this week, and one-tap cheers — never goals, steps, or notes.',
      'Daily Reminders: Enable optional browser notifications at your chosen time while Motivate Me is open in a tab.',
      'In-App Notifications: Tap the bell icon in the header to view up to 100 recent private updates, mark items read, or clear them all.',
      'Profile & Preferences: View your sign-in email, update your display name or timezone, pick up to 3 Boost themes, send feedback, or permanently delete your account and data anytime.',
    ],
  },
]

const USE_CASES: UseCase[] = [
  {
    title: 'Build a new daily habit',
    steps: 'Create a goal, add a 5-minute repeating step for your chosen weekdays, and turn on a Daily Reminder on Profile.',
    route: '/goals',
    routeLabel: 'Start in Goals',
  },
  {
    title: 'Beat procrastination when you feel stuck',
    steps: 'Open Today, start the 2-minute Just Start timer on your next step, and let go of stale carry-over items without guilt.',
    route: '/',
    routeLabel: 'Go to Today',
  },
  {
    title: 'Run a focused 1–3 week sprint',
    steps: 'Join a Challenge, log a short private note with each daily check-in, and review your progress in Recap.',
    route: '/challenges',
    routeLabel: 'Browse Challenges',
  },
  {
    title: 'Stay accountable with a friend',
    steps: 'Generate a 1:1 Buddy invite code on Profile, pair up, and send a quick daily cheer from Today.',
    route: '/profile',
    routeLabel: 'Pair on Profile',
  },
  {
    title: 'Curate personal inspiration',
    steps: 'Pick up to 3 Boost themes on Profile, star Daily Boosts and Wall notes you love, and revisit them anytime in Favorites.',
    route: '/favorites',
    routeLabel: 'Open Favorites',
  },
]

const FAQS: FaqItem[] = [
  {
    question: 'What happens if I miss a day?',
    answer:
      'If you have a streak freeze left (you start with 2), it automatically covers the missed day so your streak stays intact. You earn 1 freeze back for every 7 consecutive active days, up to 2. If your streak does reset, your Welcome Back banner helps you restart cleanly.',
  },
  {
    question: 'Can my accountability buddy or other users see my goals or steps?',
    answer:
      'No. Your goals, tiny steps, carry-over items, and challenge check-in notes are completely private. A paired buddy only sees your display name, whether you finished a step today, your active days in the last 7, and daily cheers.',
  },
  {
    question: 'Why did "Ideas for me" or "Get step ideas" stop for today?',
    answer:
      'AI-generated goal and step ideas are limited to 10 requests per day to keep the service sustainable. Only your goal titles are sent to generate suggestions. Built-in curated ideas are always available with no limit.',
  },
  {
    question: 'How do I delete my account and data?',
    answer:
      'Go to Profile and scroll to the "Your data" section, then select "Delete my account and data". This permanently deletes your sign-in account and all associated records, including wall notes.',
  },
]

function matchesQuery(query: string, ...fields: string[]): boolean {
  if (!query) return true
  const needle = query.toLowerCase()
  return fields.some((f) => f.toLowerCase().includes(needle))
}

export function HelpPage() {
  const [query, setQuery] = useState('')
  const cleanQuery = query.trim()

  const filteredFeatures = FEATURES.filter((f) =>
    matchesQuery(cleanQuery, f.title, f.summary, ...f.points),
  )
  const filteredUseCases = USE_CASES.filter((u) =>
    matchesQuery(cleanQuery, u.title, u.steps),
  )
  const filteredFaqs = FAQS.filter((item) =>
    matchesQuery(cleanQuery, item.question, item.answer),
  )

  const noResults =
    cleanQuery.length > 0 &&
    filteredFeatures.length === 0 &&
    filteredUseCases.length === 0 &&
    filteredFaqs.length === 0

  return (
    <div className="space-y-6">
      <section aria-labelledby="help-heading" className={`${cardClass} space-y-4`}>
        <div className="space-y-1">
          <h1 id="help-heading" className="text-2xl font-semibold text-indigo-900">
            Help &amp; Guide
          </h1>
          <p className="text-sm text-slate-600">
            Everything you can do in Motivate Me, how the pieces fit together, and how to get the most out of tiny daily
            steps.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="help-search" className="sr-only">
            Search help topics
          </label>
          <input
            id="help-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search topics (e.g. freezes, buddy, XP, challenges, AI)..."
            className={inputClass}
          />
          {cleanQuery && (
            <button type="button" onClick={() => setQuery('')} className={buttonSecondary}>
              Clear
            </button>
          )}
        </div>

        {!cleanQuery && (
          <div className="space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
            <h2 className="font-semibold text-slate-900">Why Motivate Me works</h2>
            <p>
              Big goals fail when they feel too heavy to start. Motivate Me keeps each step around five minutes, gives
              you a two-minute <strong>Just Start</strong> timer to break inertia, and protects your momentum with
              automatic streak freezes — all in a calm, private space with zero ads or public pressure.
            </p>
            <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-950">
              <p className="font-semibold">Quick start in 60 seconds:</p>
              <ol className="mt-1 list-inside list-decimal space-y-0.5">
                <li>Pick a starter idea on Today or create a goal in Goals.</li>
                <li>Add one 5-minute tiny step (or tap Get step ideas).</li>
                <li>Start the 2-minute timer or tap Done to earn your first +10 XP and First Step badge.</li>
              </ol>
            </div>
          </div>
        )}
      </section>

      {noResults && (
        <section className={`${cardClass} space-y-3 text-center`}>
          <p className="text-sm text-slate-700">No help topics matched &ldquo;{cleanQuery}&rdquo;.</p>
          <button type="button" onClick={() => setQuery('')} className={buttonSecondary}>
            Clear search
          </button>
        </section>
      )}

      {filteredFeatures.length > 0 && (
        <section aria-labelledby="capabilities-heading" className="space-y-3">
          <h2 id="capabilities-heading" className="text-lg font-semibold text-slate-900">
            Core capabilities
          </h2>
          {filteredFeatures.map((feature) => (
            <article key={feature.id} className={`${cardClass} space-y-3`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{feature.title}</h3>
                  <p className="text-sm text-slate-600">{feature.summary}</p>
                </div>
                <Link to={feature.route} className={`${buttonSecondary} shrink-0 px-3 py-1 text-xs`}>
                  {feature.routeLabel}
                </Link>
              </div>
              <ul className="list-inside list-disc space-y-1.5 text-sm text-slate-700">
                {feature.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {filteredUseCases.length > 0 && (
        <section aria-labelledby="use-cases-heading" className={`${cardClass} space-y-4`}>
          <h2 id="use-cases-heading" className="text-lg font-semibold text-slate-900">
            Common ways people use Motivate Me
          </h2>
          <ul className="space-y-3">
            {filteredUseCases.map((useCase) => (
              <li
                key={useCase.title}
                className="flex flex-col justify-between gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row sm:items-center"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">{useCase.title}</p>
                  <p className="text-xs text-slate-600">{useCase.steps}</p>
                </div>
                <Link to={useCase.route} className={`${buttonSecondary} shrink-0 self-start px-3 py-1 text-xs sm:self-center`}>
                  {useCase.routeLabel}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {filteredFaqs.length > 0 && (
        <section aria-labelledby="faq-heading" className={`${cardClass} space-y-3`}>
          <h2 id="faq-heading" className="text-lg font-semibold text-slate-900">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-slate-100">
            {filteredFaqs.map((item) => (
              <details key={item.question} className="group py-3 first:pt-0 last:pb-0">
                <summary className="cursor-pointer list-none text-sm font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
                  {item.question}
                </summary>
                <p className="mt-2 text-sm text-slate-600">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="support-heading" className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 id="support-heading" className="text-base font-semibold text-slate-900">
            Still need a hand?
          </h2>
          <p className="text-sm text-slate-600">Share a question, bug, or idea with the admin, or review our data practices.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/feedback" state={{ from: '/help' }} className={buttonSecondary}>
            Send Feedback
          </Link>
          <Link
            to="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonSecondary}
          >
            Privacy and data
          </Link>
        </div>
      </section>
    </div>
  )
}
