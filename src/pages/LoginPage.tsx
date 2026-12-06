import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/authContext'
import { buttonPrimary, cardClass, inputClass } from '../components/ui'
import { friendlyError } from '../lib/errors'

export function LoginPage() {
  const { sendMagicLink } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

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
      <main className={`${cardClass} w-full max-w-md space-y-4`}>
        <h1 className="text-2xl font-semibold text-slate-900">Motivate Me</h1>
        {sent ? (
          <p className="text-slate-700" role="status">
            Check your email for a sign-in link. You can close this tab and open the link on this device.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-sm text-slate-600">Enter your email and we will send you a sign-in link. No password needed.</p>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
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
            <button type="submit" disabled={submitting || !email.trim()} className={`${buttonPrimary} w-full`}>
              {submitting ? 'Sending...' : 'Send sign-in link'}
            </button>
            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
          </form>
        )}
      </main>
    </div>
  )
}
