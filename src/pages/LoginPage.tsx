import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/authContext'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import { friendlyError } from '../lib/errors'

export function LoginPage() {
  const { signInWithGoogle, sendMagicLink } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [redirecting, setRedirecting] = useState(false)

  async function handleGoogle() {
    setError(null)
    setRedirecting(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      setError(friendlyError(err))
      setRedirecting(false)
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await sendMagicLink(email.trim())
      setSent(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4">
      <main className={`${cardClass} w-full max-w-md space-y-5`}>
        <h1 className="text-2xl font-semibold text-slate-900">Motivate Me</h1>

        {sent ? (
          <p className="text-slate-700" role="status">
            Check your email for a sign-in link. You can close this tab and open the link on this device.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-sm text-slate-600">Sign in with your Google account. No password needed.</p>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={redirecting}
                className={`${buttonPrimary} w-full`}
              >
                {redirecting ? 'Opening Google...' : 'Continue with Google'}
              </button>
            </div>

            <details className="rounded-xl bg-slate-50 p-3 text-sm">
              <summary className="cursor-pointer font-medium text-slate-700">
                Owner sign-in with an email link
              </summary>
              <form onSubmit={handleSubmit} className="mt-3 space-y-3">
                <p className="text-slate-600">
                  Email links only work for the app owner. Everyone else should use Google.
                </p>
                <label htmlFor="email" className="block font-medium text-slate-700">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
                <button type="submit" disabled={submitting || !email.trim()} className={`${buttonSecondary} w-full`}>
                  {submitting ? 'Sending...' : 'Send sign-in link'}
                </button>
              </form>
            </details>

            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}
