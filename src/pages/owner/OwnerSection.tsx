import type { ReactNode } from 'react'
import { cardClass } from '../../components/ui'

interface OwnerSectionProps {
  title: string
  /** Open when the page loads. Sections start folded unless this is set. */
  defaultOpen?: boolean
  children: ReactNode
}

/**
 * A folding card for the Admin page. The title is always visible, so the page
 * reads as a list you can open one area at a time. It uses the native
 * `<details>` element, so it works with the keyboard and screen readers, and
 * the open state survives re-renders.
 */
export function OwnerSection({ title, defaultOpen = false, children }: OwnerSectionProps) {
  return (
    <details open={defaultOpen} className={`${cardClass} group`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        <span
          aria-hidden="true"
          className="text-sm text-slate-500 transition-transform duration-200 group-open:rotate-180"
        >
          ▼
        </span>
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  )
}
