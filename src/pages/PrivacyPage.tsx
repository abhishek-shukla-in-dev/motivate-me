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
            Motivate Me stores only what it needs to work: your display name, timezone, the boost themes you pick, goals (with an optional target date), tiny steps
            (including steps you set to repeat every day), challenge check-ins (with any private note you add to one), favorites, badges, XP, and any
            notes you post to the wall.
          </p>
          <p>
            <strong>Signing in.</strong> When you continue with Google, Google shares your email address, name
            and profile picture with our sign-in provider (Supabase) so it can create your account. The email
            address identifies your account and is never shown to other people. Motivate Me does not show your
            Google name or picture anywhere, and it does not ask Google for anything beyond this basic profile.
          </p>
          <p>
            <strong>Step ideas.</strong> When you tap &ldquo;Get step ideas&rdquo;, the title of that goal is
            sent to Anthropic, the AI provider, which writes a few suggested steps. Nothing else is sent: not
            your name, email or account ID. The suggestions are not saved unless you add them as steps. We keep
            the time, model, token counts and outcome of each request, so we can limit it to 10 a day and track cost. Anthropic handles the goal title under
            its own data policies.
          </p>
          <p>
            <strong>Goal ideas.</strong> When you tap &ldquo;Ideas for me&rdquo; on the Goals page, the titles of
            your active goals are sent to Anthropic, so the suggestions do not repeat them. Nothing else is sent.
            The built-in goal ideas are never sent anywhere. Each request counts toward the same daily limit and
            is recorded in the same way as step ideas.
          </p>
          <p>
            <strong>Feedback and the admin.</strong> Feedback you send is read by the admin. The admin
            can also see a summary for each other member: their display name, when they last finished a step,
            how many steps they finished and on how many days in the last 7, and their XP. The summary never
            includes goal, step or note text, and other members cannot see it.
          </p>
          <p>
            <strong>Admin moderation.</strong> The admin can see the text of wall notes that were reported or
            hidden, together with the display name of the person who posted each one. The admin can hide a note,
            show it again, or delete it. Hiding and showing again are reversible. The admin can also pause new
            notes for everyone. Notes are never linked to an email address in the admin&apos;s view.
          </p>
          <p>
            <strong>Admin account actions.</strong> The admin can rename an account&apos;s display name, block an
            account, unblock it, export it, or delete it. Blocking stops new sign-ins and hides that
            account&apos;s wall notes. A session that is already open can continue for up to about an hour
            before it stops working. Deleting an account from this page removes the same data as deleting it
            yourself, as described above. An export is a copy of that account&apos;s records, including its
            email address, and is downloaded to the admin&apos;s computer. The admin&apos;s account list shows
            display names and counts only, never email addresses.
          </p>
          <p>
            <strong>Admin audit log.</strong> Every admin action (for example, hiding a note, blocking an
            account or changing a switch) is recorded with the time, the action, and the ID of the account or
            item it touched. The log never contains the text of notes, feedback, announcements or goals.
          </p>
          <p>
            <strong>AI usage records.</strong> For each step-ideas request we keep the time, the model name, the
            number of input and output tokens, and whether it succeeded. These are counts, not message content.
            They are used to limit usage and estimate cost. The admin can see the totals across all users.
          </p>
          <p>
            <strong>Feedback status and announcements.</strong> Feedback is marked new, reviewed or done by the
            admin. An announcement is a short message shown to everyone signed in while it is live. Dismissing
            one is remembered only in your browser and is not sent to us.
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
            <strong>Reactions.</strong> You can react to a wall note with a heart, &ldquo;strong&rdquo; or
            &ldquo;thanks&rdquo;. Reactions are anonymous too: other people see only how many people reacted,
            never who. We store which note you reacted to, so you can see your own reactions and take one back.
            They are deleted with your account, and with the note if it is deleted. The admin&apos;s views
            show counts only, but an export of an account includes that account&apos;s own reactions.
          </p>
          <p>
            <strong>Accountability buddy.</strong> Pairing with a friend is opt-in and strictly one-to-one.
            Your buddy sees only your display name, whether you finished a step today, how many days you were
            active in the last seven, and whether you sent them a one-tap cheer today. They never see your
            email address, goals, step text, or notes. Either person can unpair at any time, which removes the
            link and cheers between you.
          </p>
          <p>
            <strong>Notifications.</strong> In-app notifications keep a private list of up to 100 recent
            updates for you (such as completed steps, finished goals, badges, profile changes, and buddy
            cheers). Only you can see them, you can mark them read or clear them at any time, they are
            deleted with your account, and an admin export of your account includes them.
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
