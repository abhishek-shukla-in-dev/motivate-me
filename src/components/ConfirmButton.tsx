import { useState } from 'react'
import { buttonDanger, buttonSecondary } from './ui'

interface ConfirmButtonProps {
  /** Label for the first press, e.g. "Delete". */
  label: string
  /** Label for the second press, e.g. "Yes, delete". */
  confirmLabel: string
  /** Its result is ignored; the caller shows any outcome itself. */
  onConfirm: () => unknown
  disabled?: boolean
}

/**
 * A destructive action that needs a second press. The first press only asks.
 * Used for every owner action that removes or blocks something.
 */
export function ConfirmButton({ label, confirmLabel, onConfirm, disabled }: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!armed) {
    return (
      <button type="button" className={buttonSecondary} disabled={disabled} onClick={() => setArmed(true)}>
        {label}
      </button>
    )
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={buttonDanger}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await onConfirm()
          } finally {
            setBusy(false)
            setArmed(false)
          }
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className={buttonSecondary} disabled={busy} onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  )
}
