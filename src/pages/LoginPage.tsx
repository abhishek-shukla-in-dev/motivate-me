import { useState } from 'react'
import { useAuth } from '../auth/authContext'
import { buttonPrimary, cardClass } from '../components/ui'
import { friendlyError } from '../lib/errors'

export function LoginPage() {
  const { signInWithGoogle } = useAuth()
  const [error, setError] = useState<string | null>(null)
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

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4">
      <main className={`${cardClass} w-full max-w-md space-y-5`}>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Motivate Me</h1>
          <p className="text-sm font-medium text-indigo-700">Tiny steps. Real progress.</p>
        </div>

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

        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
      </main>
    </div>
  )
}
