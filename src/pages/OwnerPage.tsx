import { useApp } from '../app/appContext'
import { cardClass } from '../components/ui'
import { friendlyError } from '../lib/errors'
import { useLoader } from '../lib/useLoader'
import { AccountsSection } from './owner/AccountsSection'
import { ActionsSection } from './owner/ActionsSection'
import { AnnouncementsSection } from './owner/AnnouncementsSection'
import { ContentSection } from './owner/ContentSection'
import { FeedbackSection } from './owner/FeedbackSection'
import { InsightsSection } from './owner/InsightsSection'
import { ModerationSection } from './owner/ModerationSection'
import { SettingsSection } from './owner/SettingsSection'

/**
 * Owner only. The server refuses to return anything to other people, so this
 * page is just the view. Every section shows counts, names or the content users
 * posted publicly. It never shows goal or step text.
 */
export function OwnerPage() {
  const { repo, notify } = useApp()

  const { data: isOwner } = useLoader<boolean>(
    () => repo.isOwner(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  if (isOwner === false) {
    return (
      <section className={cardClass}>
        <p className="text-slate-700">This page is only for the admin.</p>
      </section>
    )
  }
  if (isOwner === undefined) return <p className="text-center text-slate-600">Loading...</p>

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-indigo-900">Admin</h1>

      <InsightsSection />
      <SettingsSection />
      <AnnouncementsSection />
      <ModerationSection />
      <AccountsSection />
      <ContentSection />
      <FeedbackSection />
      <ActionsSection />
    </div>
  )
}
