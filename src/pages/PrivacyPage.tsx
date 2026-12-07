import { Link } from 'react-router-dom'
import { cardClass } from '../components/ui'

/** Public page. Also reachable while signed out. */
export function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4 py-10 text-slate-800">
      <main className="mx-auto max-w-2xl space-y-6">
        <Link to="/" className="text-sm font-medium text-indigo-700 underline underline-offset-2">
          Back to Motivate Me
        </Link>

        <section className={`${cardClass} space-y-4 text-sm leading-relaxed`}>
          <h1 className="text-2xl font-semibold text-slate-900">Privacy and data</h1>
          <p>
            Motivate Me stores only what it needs to work: your display name, timezone, goals, tiny steps
            (including steps you set to repeat every day), challenge check-ins, favorites, badges, XP, and any
            notes you post to the wall.
          </p>
          <p>
            <strong>Signing in.</strong> If you continue with Google, Google shares your email address, name
            and profile picture with our sign-in provider (Supabase) so it can create your account. If you use
            an email link instead, only your email address is stored. The email address identifies your
            account and is never shown to other people. Motivate Me does not show your Google name or
            picture anywhere, and it does not ask Google for anything beyond this basic profile.
          </p>
          <p>
            <strong>Step ideas.</strong> When you tap &ldquo;Get step ideas&rdquo;, the title of that goal is
            sent to Anthropic, the AI provider, which writes a few suggested steps. Nothing else is sent: not
            your name, email or account ID. The suggestions are not saved unless you add them as steps. We keep
            only the time of each request, so we can limit it to 10 a day. Anthropic handles the goal title under
            its own data policies.
          </p>
          <p>
            <strong>Feedback and the app owner.</strong> Feedback you send is read by the app owner. The owner
            can also see a summary for each other member: their display name, when they last finished a step,
            how many steps they finished and on how many days in the last 7, and their XP. The summary never
            includes goal, step or note text, and other members cannot see it.
          </p>
          <p>
            Your data is stored by Supabase (database and sign-in) and the app is served by Vercel. Motivate
            Me does not use your data for advertising and does not sell it.
          </p>
          <p>
            Wall notes are anonymous to other people. They are not linked to your name on the wall, but the
            service can identify who posted a note for moderation and for account deletion.
          </p>
          <p>
            We record basic product events (for example, that a step was completed) to understand which
            features help. These events are tied to your account and contain no message content.
          </p>
          <p>
            You can delete your account and all of your data from your Profile page at any time. Deletion
            removes your account, including the email, name and picture from sign-in, and all of your
            records. Notes you posted are removed with your account.
          </p>
          <p>
            In local mode (no sign-in configured), all data stays in this browser&apos;s local storage and is
            never sent anywhere.
          </p>
          <p className="text-xs text-slate-500">
            This page is a summary for the MVP, not legal advice. Replace it with your reviewed privacy policy
            and terms before a public launch.
          </p>
        </section>
      </main>
    </div>
  )
}
