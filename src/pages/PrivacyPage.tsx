import { Link } from 'react-router-dom'
import { cardClass } from '../components/ui'

/** Public page. Also reachable while signed out. */
export function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4 py-10 text-slate-800">
      <main className="mx-auto max-w-2xl space-y-6">
        <section className={`${cardClass} space-y-4 text-sm leading-relaxed`}>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-slate-900">Privacy and data</h1>
            <p className="text-xs font-medium text-indigo-700">Tiny steps. Real progress.</p>
          </div>
          <p>
            Motivate Me stores only what it needs to work: your display name, timezone, the boost themes you pick,
            goals (with an optional target date), tiny steps (including steps you set to repeat on chosen days of the
            week), challenge check-ins (with any private note you add to one), favorites (Daily Boosts and starred
            wall notes), badges, XP, in-app notifications, and any notes you post to the wall.
          </p>
          <p>
            <strong>Signing in.</strong> When you sign in with Google, Google shares your email address, name and
            profile picture with our sign-in provider (Supabase) so it can create your account. Your email address
            identifies your account, is shown to you on your Profile page, and is used as your default display name
            until you change it. It is never shown to other members. Motivate Me does not show your Google name or
            picture anywhere, and it does not ask Google for anything beyond this basic profile.
          </p>
          <p>
            <strong>Step ideas.</strong> When you tap &ldquo;Get step ideas&rdquo;, the title of that goal is sent to
            Anthropic, the AI provider, which writes a few suggested steps. Nothing else is sent: not your name, email
            or account ID. The suggestions are not saved unless you add them as steps. We keep the time, model, token
            counts and outcome of each request, so we can limit it to 10 a day and track cost. Anthropic handles the
            goal title under its own data policies.
          </p>
          <p>
            <strong>Goal ideas.</strong> When you tap &ldquo;Ideas for me&rdquo; on the Goals page, the titles of your
            active goals are sent to Anthropic, so the suggestions do not repeat them. Nothing else is sent. The
            built-in goal ideas are never sent anywhere. Each request counts toward the same daily limit and is
            recorded in the same way as step ideas.
          </p>
          <p>
            <strong>Feedback and the admin.</strong> Feedback you send from your Profile page is read by the admin. The
            admin can also see aggregate product health counts (such as weekly active users, challenge runs, wall
            totals, and AI usage) that never include goal, step, or private note text.
          </p>
          <p>
            <strong>Admin moderation.</strong> The admin can see all wall notes together with the display name of the
            person who posted each one and any report counts. The admin can hide a note, show it again, or delete it.
            Hiding and showing again are reversible. The admin can also pause new notes for everyone. Notes are never
            linked to an email address in the wall moderation view.
          </p>
          <p>
            <strong>Admin account actions.</strong> The admin&apos;s Accounts table shows each account&apos;s display
            name, email address, join date, last sign-in, and XP. From that table, the admin can block an account,
unblock it, clear its activity data (resetting goals, steps, notes, favorites, notifications, XP, and buddy
              pairing while keeping the account), or permanently delete it. Blocking stops new sign-ins and hides that account&apos;s wall notes; a session
            already open can continue for up to about an hour before it stops working. Deleting an account removes the
            same data as deleting it yourself, as described below.
          </p>
          <p>
            <strong>Admin audit log.</strong> Every admin action (for example, hiding a note, blocking an account,
            clearing data, or changing a switch) is recorded with the time, the action, and the ID of the account or
            item it touched. The log never contains the text of notes, feedback, announcements or goals.
          </p>
          <p>
            <strong>AI usage records.</strong> For each step-ideas or goal-ideas request we keep the time, the model
            name, the number of input and output tokens, and whether it succeeded. These are counts, not message
            content. They are used to limit usage and estimate cost. The admin can see the totals across all users.
          </p>
          <p>
            <strong>Feedback status and announcements.</strong> Feedback is marked new, reviewed or done by the admin.
            An announcement is a short message shown to everyone signed in while it is live. Dismissing one is
            remembered only in your browser and is not sent to us.
          </p>
          <p>
            Your data is stored by Supabase (database and sign-in) and the app is served by Vercel. Motivate Me does
            not use your data for advertising and does not sell it.
          </p>
          <p>
            Wall notes are anonymous to other people. They are not linked to your name on the wall, but the service can
            identify who posted a note for moderation and for account deletion.
          </p>
          <p>
            <strong>Reactions and favorites.</strong> You can react to a wall note with a heart or star it to save it
            to your private Favorites. Reactions are anonymous: other people see only how many hearts a note has, never
            who reacted. We store which notes you hearted or starred so you can view and undo them. They are deleted
            with your account, and with the note if it is deleted.
          </p>
          <p>
            <strong>Accountability buddy.</strong> Pairing with a friend is opt-in and strictly one-to-one. Your buddy
            sees only your display name, whether you finished a step today, how many days you were active in the last
            seven, and whether you sent them a one-tap cheer today. They never see your email address, goals, step
            text, or notes. Either person can unpair at any time, which removes the link and cheers between you.
          </p>
          <p>
            <strong>Notifications.</strong> In-app notifications keep a private list of up to 100 recent updates for
            you (such as completed steps, finished goals, badges, profile changes, and buddy cheers). Only you can see
            them, you can mark them read or clear them at any time, and they are deleted with your account.
          </p>
          <p>
            We record basic product events (for example, that a step was completed) to understand which features help.
            These events are tied to your account and contain no message content.
          </p>
          <p>
            You can delete your account and all of your data from your Profile page at any time. Deletion removes your
            account, including the email, name and picture from sign-in, and all of your records. Notes you posted are
            removed with your account.
          </p>

          <div className="space-y-2 border-t border-slate-100 pt-4">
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
              <Link to="/about" className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
                About
              </Link>
              ,{' '}
              <Link to="/help" className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
                Help
              </Link>
              , and{' '}
              <Link
                to="/feedback"
                className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
              >
                Send Feedback
              </Link>
              .
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
