import { useState } from 'react'
import { useApp } from '../../app/appContext'
import { ConfirmButton } from '../../components/ConfirmButton'
import { InlineTextEdit } from '../../components/InlineTextEdit'
import { buttonSecondary, cardClass } from '../../components/ui'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

const NAME_MAX = 40

function dateLabel(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString() : 'never'
}

/** Saves the export as a JSON file the owner can keep or hand over. */
function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * Accounts with display names and counts only. The owner can rename, block,
 * unblock, export or delete an account. Owner accounts are shown but not changed.
 */
export function AccountsSection() {
  const { repo, notify } = useApp()
  const [renamingId, setRenamingId] = useState<string | null>(null)

  const { data, reload } = useLoader(
    () => repo.owner.listAccounts(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const options = (success: string) => ({ success, notify, reload })

  async function handleExport(id: string) {
    try {
      const exported = await repo.owner.exportAccount(id)
      downloadJson(`motivate-me-account-${id.slice(0, 8)}.json`, exported)
      notify('Export downloaded.')
    } catch (error) {
      notify(friendlyError(error))
    }
  }

  return (
    <section aria-labelledby="accounts-heading" className={`${cardClass} space-y-4`}>
      <div className="space-y-1">
        <h2 id="accounts-heading" className="text-lg font-semibold text-slate-900">
          Accounts
        </h2>
        <p className="text-sm text-slate-600">
          Names and counts only. Blocking signs the person out and hides their wall notes. Deleting removes their
          account and data for good. Export gives a copy of their data first.
        </p>
      </div>

      {data === undefined && <p className="text-sm text-slate-600">Loading...</p>}
      {data?.length === 0 && <p className="text-sm text-slate-600">No accounts yet.</p>}

      <ul className="divide-y divide-slate-100">
        {data?.map((account) => (
          <li key={account.id} className="space-y-2 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-slate-900">{account.name}</p>
              {account.isOwnerAccount && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800">Owner</span>
              )}
              {account.isBlocked && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">Blocked</span>
              )}
            </div>
            <p className="text-slate-600">
              Joined {dateLabel(account.joinedAt)} · last sign-in {dateLabel(account.lastSignInAt)} ·{' '}
              {account.stepsLast7} steps in 7 days · {account.xp} XP
            </p>

            {renamingId === account.id ? (
              <InlineTextEdit
                initial={account.name}
                label={`Rename ${account.name}`}
                maxLength={NAME_MAX}
                onCancel={() => setRenamingId(null)}
                onSave={async (text) => {
                  let saved = false
                  await runOwnerAction(
                    async () => {
                      await repo.owner.renameAccount(account.id, text)
                      saved = true
                      setRenamingId(null)
                    },
                    options('Name updated.'),
                  )
                  return saved
                }}
              />
            ) : account.isOwnerAccount ? (
              <p className="text-xs text-slate-500">Owner accounts can only be changed in the database.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonSecondary} onClick={() => setRenamingId(account.id)}>
                  Rename
                </button>
                <button type="button" className={buttonSecondary} onClick={() => void handleExport(account.id)}>
                  Export data
                </button>
                {account.isBlocked ? (
                  <ConfirmButton
                    label="Unblock"
                    confirmLabel="Yes, unblock"
                    onConfirm={() =>
                      runOwnerAction(() => repo.owner.unblockAccount(account.id), options('Account unblocked.'))
                    }
                  />
                ) : (
                  <ConfirmButton
                    label="Block"
                    confirmLabel="Yes, block"
                    onConfirm={() =>
                      runOwnerAction(async () => {
                        const hidden = await repo.owner.blockAccount(account.id)
                        return hidden === 1
                          ? 'Blocked. 1 wall note was hidden.'
                          : `Blocked. ${hidden} wall notes were hidden.`
                      }, options('Account blocked.'))
                    }
                  />
                )}
                <ConfirmButton
                  label="Delete account"
                  confirmLabel="Yes, delete everything"
                  onConfirm={() =>
                    runOwnerAction(() => repo.owner.deleteAccount(account.id), options('Account deleted.'))
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
