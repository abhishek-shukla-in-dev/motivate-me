import { Link } from 'react-router-dom'
import { cardClass } from '../components/ui'

/** Public page. Also reachable while signed out. */
export function AboutPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4 py-10 text-slate-800">
      <main className="mx-auto max-w-2xl space-y-6">
        <Link to="/" className="text-sm font-medium text-indigo-700 underline underline-offset-2">
          Back to Motivate Me
        </Link>

        <section className={`${cardClass} space-y-5 text-sm leading-relaxed`}>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-slate-900">About Motivate Me</h1>
            <p className="text-xs font-medium text-indigo-700">Tiny steps. Real progress.</p>
          </div>

          <p>
            Motivate Me is a calm, privacy-first daily habit app that turns big intentions into five-minute steps you
            can actually finish today.
          </p>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Why it&apos;s built this way</h2>
            <ul className="list-inside list-disc space-y-1 text-slate-700">
              <li>Five-minute tiny steps and a two-minute Just Start timer to beat overwhelm and procrastination.</li>
              <li>Automatic streak freezes so a single missed day never erases your momentum.</li>
              <li>Anonymous encouragement on the Wall and a private Favorites collection for boosts and notes you love.</li>
              <li>Privacy by default: your goals, steps, and notes stay yours, with no ads and no data selling.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Who it&apos;s for</h2>
            <p>
              Motivate Me is designed for people building small daily habits, anyone who feels stuck starting big
              goals, and friends who want light 1:1 accountability without public feeds or social pressure.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">What&apos;s new</h2>
            <ul className="list-inside list-disc space-y-1 text-slate-700">
              <li>Searchable in-app Help &amp; Guide covering every feature and workflow.</li>
              <li>Daily Boost carousel with 3 curated boosts per day and one-tap starring.</li>
              <li>Wall heart reactions and starred wall notes saved directly to Favorites.</li>
              <li>In-app Notification Center and 1:1 Accountability Buddy pairing.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">AI features, explained plainly</h2>
            <p>
              Optional &ldquo;Ideas for me&rdquo; and &ldquo;Get step ideas&rdquo; suggestions are powered by Claude
              (Anthropic). Only your goal title is sent — never your name, email, or account ID — and usage is limited
              to 10 requests per day. Built-in curated ideas are always available with no limit.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Accessibility</h2>
            <p>
              Motivate Me is built to meet WCAG 2.1 AA accessibility standards, with keyboard navigation, screen-reader
              labels, and automated accessibility checks across every page.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">About the creator</h2>
            <p>
              Motivate Me is created by <strong>Abhishek Shukla</strong> to make everyday progress feel calmer,
              lighter, and more sustainable. Built with React, Supabase, and Vercel.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Get in touch</h2>
            <p>
              Have a question, idea, or bug to report? Email{' '}
              <a
                href="mailto:abhishek.shukla.in@gmail.com"
                className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
              >
                abhishek.shukla.in@gmail.com
              </a>
              , or explore{' '}
              <Link to="/help" className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
                Help
              </Link>
              ,{' '}
              <Link
                to="/feedback"
                className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
              >
                Send Feedback
              </Link>
              , and{' '}
              <Link
                to="/privacy"
                className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
              >
                Privacy and data
              </Link>
              .
            </p>
          </div>

          <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
            Motivate Me · Last updated December 2026
          </p>
        </section>
      </main>
    </div>
  )
}
