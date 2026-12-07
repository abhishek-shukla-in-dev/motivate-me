import { useState, type FormEvent } from 'react'
import { buttonPrimary, buttonSecondary, inputClass } from './ui'

interface InlineTextEditProps {
  initial: string
  label: string
  maxLength: number
  /** Resolves true when saved (the editor then closes), false when it failed (it stays open). */
  onSave: (text: string) => Promise<boolean>
  onCancel: () => void
}

/** A small edit-in-place form. Used for step text and goal names. */
export function InlineTextEdit({ initial, label, maxLength, onSave, onCancel }: InlineTextEditProps) {
  const [text, setText] = useState(initial)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave(text)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2 sm:flex-row" aria-label={label}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={maxLength}
        aria-label={label}
        autoFocus
        className={inputClass}
      />
      <div className="flex shrink-0 gap-2">
        <button
          type="submit"
          disabled={saving || text.trim().length === 0}
          className={`${buttonPrimary} px-3 py-1 text-xs`}
        >
          Save
        </button>
        <button type="button" onClick={onCancel} className={`${buttonSecondary} px-3 py-1 text-xs`}>
          Cancel
        </button>
      </div>
    </form>
  )
}
