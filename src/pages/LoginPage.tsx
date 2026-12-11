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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4 py-8">
      <main className={`${cardClass} w-full max-w-md space-y-5`}>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Motivate Me</h1>
          <p className="text-sm font-medium text-indigo-700">Tiny steps. Real progress.</p>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={handleGoogle}
            disabled={redirecting}
            className={`${buttonPrimary} w-full`}
          >
            {redirecting ? 'Opening Google...' : 'Sign In with Google'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
      </main>

      <footer className="mt-6 flex items-center justify-center gap-3 text-center text-xs text-slate-600">
        <a
          href="/about"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-slate-800"
        >
          About
        </a>
        <span aria-hidden="true">·</span>
        <a
          href="/help"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-slate-800"
        >
          Help
        </a>
        <span aria-hidden="true">·</span>
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-slate-800"
        >
          Privacy and data
        </a>
      </footer>
    </div>
  )
}
