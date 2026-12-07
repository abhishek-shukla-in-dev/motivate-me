import { useState, type FormEvent } from 'react'
import { useApp } from '../../app/appContext'
import { buttonPrimary, buttonSecondary, cardClass, inputClass } from '../../components/ui'
import type { OwnerBoost, OwnerChallenge } from '../../data/owner'
import { friendlyError } from '../../lib/errors'
import { useLoader } from '../../lib/useLoader'
import { runOwnerAction } from './runOwnerAction'

type Editing =
  | { kind: 'boost'; boost: OwnerBoost | null }
  | { kind: 'challenge'; challenge: OwnerChallenge | null }
  | null

function parseTags(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0)
}

/**
 * Boosts and challenges the app offers. Retiring one stops new offers and starts;
 * it does not delete anything, so favorites and running challenges keep working.
 */
export function ContentSection() {
  const { repo, notify } = useApp()
  const [editing, setEditing] = useState<Editing>(null)

  const { data, reload } = useLoader(
    () => repo.owner.listContent(),
    [repo],
    (error) => notify(friendlyError(error)),
  )

  const options = (success: string) => ({ success, notify, reload })

  return (
    <section aria-labelledby="content-heading" className={`${cardClass} space-y-5`}>
      <div className="space-y-1">
        <h2 id="content-heading" className="text-lg font-semibold text-slate-900">
          Boosts and challenges
        </h2>
        <p className="text-sm text-slate-600">
          Retire an item to stop offering it. Nothing is deleted. Running challenges keep their original length and
          reward, and saved favorites stay saved.
        </p>
      </div>

      {editing?.kind === 'boost' && (
        <BoostEditor
          key={editing.boost?.id ?? 'new-boost'}
          boost={editing.boost}
          onSave={async (input) => {
            const saved = await runOwnerAction(() => repo.owner.saveBoost(input), options('Boost saved.'))
            if (saved) setEditing(null)
            return saved
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'challenge' && (
        <ChallengeEditor
          key={editing.challenge?.id ?? 'new-challenge'}
          challenge={editing.challenge}
          onSave={async (input) => {
            const saved = await runOwnerAction(() => repo.owner.saveChallenge(input), options('Challenge saved.'))
            if (saved) setEditing(null)
            return saved
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium text-slate-900">Daily boosts</h3>
          <button type="button" className={buttonSecondary} onClick={() => setEditing({ kind: 'boost', boost: null })}>
            Add a boost
          </button>
        </div>
        {data === undefined && <p className="text-sm text-slate-600">Loading...</p>}
        <ul className="divide-y divide-slate-100">
          {data?.boosts.map((boost) => (
            <li key={boost.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-slate-900">{boost.text}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {boost.author}
                  {boost.tags.length > 0 ? ` · ${boost.tags.join(', ')}` : ''} · {boost.active ? 'Active' : 'Retired'}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={buttonSecondary} onClick={() => setEditing({ kind: 'boost', boost })}>
                  Edit
                </button>
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() =>
                    runOwnerAction(
                      () => repo.owner.setBoostActive(boost.id, !boost.active),
                      options(boost.active ? 'Boost retired.' : 'Boost is active again.'),
                    )
                  }
                >
                  {boost.active ? 'Retire' : 'Restore'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium text-slate-900">Challenges</h3>
          <button
            type="button"
            className={buttonSecondary}
            onClick={() => setEditing({ kind: 'challenge', challenge: null })}
          >
            Add a challenge
          </button>
        </div>
        <ul className="divide-y divide-slate-100">
          {data?.challenges.map((challenge) => (
            <li key={challenge.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{challenge.title}</p>
                <p className="text-slate-600">{challenge.description}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {challenge.durationDays} days · {challenge.xpReward} XP · {challenge.active ? 'Active' : 'Retired'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() => setEditing({ kind: 'challenge', challenge })}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() =>
                    runOwnerAction(
                      () => repo.owner.setChallengeActive(challenge.id, !challenge.active),
                      options(challenge.active ? 'Challenge retired.' : 'Challenge is active again.'),
                    )
                  }
                >
                  {challenge.active ? 'Retire' : 'Restore'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

interface BoostEditorProps {
  boost: OwnerBoost | null
  onSave: (input: { id: string; text: string; author: string; tags: string[]; active: boolean }) => Promise<boolean>
  onCancel: () => void
}

function BoostEditor({ boost, onSave, onCancel }: BoostEditorProps) {
  const [id, setId] = useState(boost?.id ?? '')
  const [text, setText] = useState(boost?.text ?? '')
  const [author, setAuthor] = useState(boost?.author ?? 'Motivate Me')
  const [tags, setTags] = useState(boost?.tags.join(', ') ?? '')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      // The database checks every field and explains any problem in its message.
      await onSave({ id, text, author, tags: parseTags(tags), active: boost?.active ?? true })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl bg-slate-50 p-4" aria-label={boost ? 'Edit boost' : 'New boost'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm text-slate-700">
          <span>Id (lowercase, dashes)</span>
          <input
            className={inputClass}
            value={id}
            disabled={boost !== null}
            onChange={(event) => setId(event.target.value.toLowerCase())}
            maxLength={40}
          />
        </label>
        <label className="space-y-1 text-sm text-slate-700">
          <span>Author</span>
          <input className={inputClass} value={author} onChange={(event) => setAuthor(event.target.value)} maxLength={40} />
        </label>
      </div>
      <label className="block space-y-1 text-sm text-slate-700">
        <span>Text (up to 280 characters)</span>
        <textarea
          className={inputClass}
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={280}
        />
      </label>
      <label className="block space-y-1 text-sm text-slate-700">
        <span>Tags, comma separated (up to 5)</span>
        <input className={inputClass} value={tags} onChange={(event) => setTags(event.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className={buttonPrimary} disabled={saving}>
          Save boost
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

interface ChallengeEditorProps {
  challenge: OwnerChallenge | null
  onSave: (input: {
    id: string
    title: string
    description: string
    durationDays: number
    xpReward: number
    active: boolean
  }) => Promise<boolean>
  onCancel: () => void
}

function ChallengeEditor({ challenge, onSave, onCancel }: ChallengeEditorProps) {
  const [id, setId] = useState(challenge?.id ?? '')
  const [title, setTitle] = useState(challenge?.title ?? '')
  const [description, setDescription] = useState(challenge?.description ?? '')
  const [durationDays, setDurationDays] = useState(String(challenge?.durationDays ?? 7))
  const [xpReward, setXpReward] = useState(String(challenge?.xpReward ?? 100))
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave({
        id,
        title,
        description,
        durationDays: Number(durationDays),
        xpReward: Number(xpReward),
        active: challenge?.active ?? true,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl bg-slate-50 p-4"
      aria-label={challenge ? 'Edit challenge' : 'New challenge'}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm text-slate-700">
          <span>Id (lowercase, dashes)</span>
          <input
            className={inputClass}
            value={id}
            disabled={challenge !== null}
            onChange={(event) => setId(event.target.value.toLowerCase())}
            maxLength={40}
          />
        </label>
        <label className="space-y-1 text-sm text-slate-700">
          <span>Title (up to 80 characters)</span>
          <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} />
        </label>
      </div>
      <label className="block space-y-1 text-sm text-slate-700">
        <span>Description (up to 280 characters)</span>
        <textarea
          className={inputClass}
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={280}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm text-slate-700">
          <span>Length in days (1 to 60)</span>
          <input
            type="number"
            min={1}
            max={60}
            className={inputClass}
            value={durationDays}
            onChange={(event) => setDurationDays(event.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm text-slate-700">
          <span>XP reward (0 to 1000)</span>
          <input
            type="number"
            min={0}
            max={1000}
            className={inputClass}
            value={xpReward}
            onChange={(event) => setXpReward(event.target.value)}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" className={buttonPrimary} disabled={saving}>
          Save challenge
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
