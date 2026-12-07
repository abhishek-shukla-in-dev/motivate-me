import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../components/ui'
import { useApp } from '../app/appContext'
import { sendFeedback } from '../domain/actions'
import { friendlyError } from '../lib/errors'

export function FeedbackPage() {
  const { repo } = useApp()
  const location = useLocation()
  // The header link passes the page the user came from, so the owner knows where it happened.
  const from = (location.state as { from?: string } | null)?.from ?? null
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      await sendFeedback(repo, body, from)
      setBody('')
      setSent(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <section aria-labelledby="feedback-heading" className={`${cardClass} space-y-4`}>
        <h1 id="feedback-heading" className="text-xl font-semibold text-slate-900">
          Send feedback
        </h1>
        <p className="text-sm text-slate-600">
          Tell the app owner what is broken, confusing or missing. Only the owner reads it, along with the
          name of the page you sent it from.
        </p>
        {sent && (
          <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Thanks. Your feedback was sent.
          </p>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="feedback-body" className="sr-only">
            Your feedback
          </label>
          <textarea
            id="feedback-body"
            value={body}
            onChange={(e) => {
              setBody(e.target.value)
              setSent(false)
            }}
            rows={5}
            maxLength={1000}
            placeholder="What would make this more useful?"
            className={inputClass}
          />
          {error && (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={sending || body.trim().length === 0} className={buttonPrimary}>
            {sending ? 'Sending...' : 'Send feedback'}
          </button>
        </form>
      </section>

      {from && (
        <Link to={from} className={`${buttonSecondary} w-full`}>
          Back to where you were
        </Link>
      )}
    </>
  )
}
