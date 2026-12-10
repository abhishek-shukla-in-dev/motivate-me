import { useApp } from '../../app/appContext'
import { OwnerSection } from './OwnerSection'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

function dateLabel(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString() : 'never'
}

const iconButtonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600'

/**
 * Accounts table for the admin. Shows Name, Email, Joined, Last Sign-in, XP, and
 * icon actions for Block/Unblock, Delete, and Clear Data.
 */
export function AccountsSection() {
  const { repo, notify } = useApp()

  const { data, reload } = useLoader(
    () => repo.owner.listAccounts(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const options = (success: string) => ({ success, notify, reload })

  return (
    <OwnerSection title="Accounts">
      <p className="text-sm text-slate-600">
        Blocking stops sign-ins and hides wall notes. Deleting removes the account and data for good. Clear data
        resets goals, steps, notes, favorites, notifications, XP, and buddy pairing while keeping the account.
      </p>

      {data === undefined && <p className="text-sm text-slate-600">Loading...</p>}
      {data?.length === 0 && <p className="text-sm text-slate-600">No accounts yet.</p>}

      {data && data.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3 font-semibold">Name</th>
                <th className="py-2 pr-3 font-semibold">Email</th>
                <th className="py-2 pr-3 font-semibold">Joined</th>
                <th className="py-2 pr-3 font-semibold">Last Sign-in</th>
                <th className="py-2 pr-3 font-semibold">XP</th>
                <th className="py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.map((account) => (
                <tr key={account.id} className="align-middle hover:bg-slate-50/80">
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{account.name}</span>
                      {account.isOwnerAccount && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">
                          Admin
                        </span>
                      )}
                      {account.isBlocked && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
                          Blocked
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{account.email ?? '—'}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">{dateLabel(account.joinedAt)}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">{dateLabel(account.lastSignInAt)}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-700">{account.xp}</td>
                  <td className="py-2.5 whitespace-nowrap">
                    {account.isOwnerAccount ? (
                      <span className="text-xs text-slate-400">—</span>
                    ) : (
                      <div className="flex items-center gap-1">
                        {account.isBlocked ? (
                          <button
                            type="button"
                            aria-label={`Unblock ${account.name}`}
                            title="Unblock"
                            className={`${iconButtonClass} text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800`}
                            onClick={() => {
                              if (!window.confirm(`Unblock ${account.name}?`)) return
                              void runOwnerAction(() => repo.owner.unblockAccount(account.id), options('Account unblocked.'))
                            }}
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={1.8}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="h-4 w-4"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <path d="M9 12l2 2 4-4" />
                            </svg>
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Block ${account.name}`}
                            title="Block"
                            className={`${iconButtonClass} hover:bg-amber-50 hover:text-amber-700`}
                            onClick={() => {
                              if (!window.confirm(`Block ${account.name}? This stops sign-ins and hides their wall notes.`)) {
                                return
                              }
                              void runOwnerAction(async () => {
                                const hidden = await repo.owner.blockAccount(account.id)
                                return hidden === 1
                                  ? 'Blocked. 1 wall note was hidden.'
                                  : `Blocked. ${hidden} wall notes were hidden.`
                              }, options('Account blocked.'))
                            }}
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={1.8}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="h-4 w-4"
                            >
                              <circle cx="12" cy="12" r="9" />
                              <line x1="5.6" y1="5.6" x2="18.4" y2="18.4" />
                            </svg>
                          </button>
                        )}

                        <button
                          type="button"
                          aria-label={`Delete ${account.name}`}
                          title="Delete"
                          className={`${iconButtonClass} hover:bg-rose-50 hover:text-rose-700`}
                          onClick={() => {
                            if (!window.confirm(`Permanently delete ${account.name} and all their data?`)) return
                            void runOwnerAction(() => repo.owner.deleteAccount(account.id), options('Account deleted.'))
                          }}
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="h-4 w-4"
                          >
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          aria-label={`Clear data for ${account.name}`}
                          title="Clear Data"
                          className={`${iconButtonClass} hover:bg-indigo-50 hover:text-indigo-700`}
                          onClick={() => {
                            if (!window.confirm(`Clear all data for ${account.name}? Their account will remain active.`)) {
                              return
                            }
                            void runOwnerAction(() => repo.owner.clearAccountData(account.id), options('Account data cleared.'))
                          }}
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="h-4 w-4"
                          >
                            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                            <path d="M3 3v5h5" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </OwnerSection>
  )
}
