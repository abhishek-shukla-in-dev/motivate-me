import { useState } from 'react'
import { useApp } from '../../app/appContext'
import { OwnerSection } from './OwnerSection'
import { buttonPrimary, buttonSecondary, inputClass } from '../../components/ui'
import type { SettingKey } from '../../data/owner'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

const MAX_GLOBAL_LIMIT = 10000

/**
 * Switches that change the app without a deploy, plus the AI usage behind the
 * step ideas. Turning something off takes effect for the next request, and the
 * server enforces each switch on its own.
 */
export function SettingsSection() {
  const { repo, notify, refreshSettings } = useApp()
  const [limitText, setLimitText] = useState<string | null>(null)

  const { data, reload } = useLoader(
    async () => ({ settings: await repo.getSettings(), usage: await repo.owner.aiUsage() }),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  async function change(key: SettingKey, value: boolean | number, success: string) {
    await runOwnerAction(
      async () => {
        await repo.owner.setSetting(key, value)
        await refreshSettings()
      },
      { success, notify, reload },
    )
  }

  async function saveLimit() {
    // An empty box reads as 0 in Number(), which would silently switch ideas off for everyone.
    const value = limitText === null || limitText.trim() === '' ? Number.NaN : Number(limitText)
    if (!Number.isInteger(value) || value < 0 || value > MAX_GLOBAL_LIMIT) {
      notify(`Enter a whole number from 0 to ${MAX_GLOBAL_LIMIT}.`)
      return
    }
    await change('ai_daily_global_limit', value, 'Daily limit saved.')
    setLimitText(null)
  }

  const settings = data?.settings
  const usage = data?.usage

  return (
    <OwnerSection title="Switches and AI">
      <p className="text-sm text-slate-600">Changes take effect straight away. Nothing needs a new release.</p>

      {settings && (
        <ul className="divide-y divide-slate-100 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium text-slate-900">The wall</p>
              <p className="text-slate-600">{settings.wallEnabled ? 'Open for new notes.' : 'Paused. No new notes.'}</p>
            </div>
            <button
              type="button"
              className={buttonSecondary}
              onClick={() =>
                change(
                  'wall_enabled',
                  !settings.wallEnabled,
                  settings.wallEnabled ? 'The wall is paused.' : 'The wall is open again.',
                )
              }
            >
              {settings.wallEnabled ? 'Pause new notes' : 'Reopen the wall'}
            </button>
          </li>

          <li className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium text-slate-900">Step and goal ideas</p>
              <p className="text-slate-600">
                {settings.stepIdeasEnabled ? 'On. Users can ask for ideas.' : 'Off. The button is hidden.'}
              </p>
            </div>
            <button
              type="button"
              className={buttonSecondary}
              onClick={() =>
                change(
                  'step_ideas_enabled',
                  !settings.stepIdeasEnabled,
                  settings.stepIdeasEnabled ? 'Step and goal ideas are off.' : 'Step and goal ideas are on.',
                )
              }
            >
              {settings.stepIdeasEnabled ? 'Turn off' : 'Turn on'}
            </button>
          </li>

          <li className="space-y-2 py-3">
            <label htmlFor="global-limit" className="font-medium text-slate-900">
              Step and goal ideas per day, all users
            </label>
            <p className="text-slate-600">Once this many requests are used in 24 hours, ideas pause until the window clears.</p>
            <div className="flex flex-wrap gap-2">
              <input
                id="global-limit"
                type="number"
                min={0}
                max={MAX_GLOBAL_LIMIT}
                inputMode="numeric"
                className={`${inputClass} max-w-32`}
                value={limitText ?? String(settings.aiDailyGlobalLimit)}
                onChange={(event) => setLimitText(event.target.value)}
              />
              <button
                type="button"
                className={buttonPrimary}
                disabled={limitText === null || limitText === String(settings.aiDailyGlobalLimit)}
                onClick={() => void saveLimit()}
              >
                Save limit
              </button>
            </div>
          </li>
        </ul>
      )}

      {usage && (
        <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <p className="font-medium text-slate-900">Last 24 hours</p>
          <p>
            {usage.requestsLastDay} of {usage.globalDailyLimit} requests used · {usage.inputTokens.toLocaleString()} input
            and {usage.outputTokens.toLocaleString()} output tokens · about ${usage.estimatedUsd.toFixed(4)} (estimate at
            list price)
          </p>
        </div>
      )}
    </OwnerSection>
  )
}
