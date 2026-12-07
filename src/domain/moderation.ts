export const MAX_NOTE_LENGTH = 140
export const MAX_NOTES_PER_DAY = 3
export const REPORT_HIDE_THRESHOLD = 3
/** New reactions one person can add in a day. Taking one back never counts against it. */
export const MAX_REACTIONS_PER_DAY = 60

/** Small starter list. Extend as needed; this is a basic guard, not full moderation. */
const BANNED_WORDS = ['idiot', 'stupid', 'moron', 'loser', 'dumb', 'ugly', 'hate', 'kill', 'die']
const BANNED_RE = new RegExp(`\\b(${BANNED_WORDS.join('|')})\\b`, 'i')

export type NoteCheck = { ok: true; body: string } | { ok: false; reason: string }

export function checkNote(raw: string): NoteCheck {
  const body = raw.trim().replace(/\s+/g, ' ')
  if (body.length === 0) {
    return { ok: false, reason: 'Write something encouraging first.' }
  }
  if (body.length > MAX_NOTE_LENGTH) {
    return { ok: false, reason: `Keep it under ${MAX_NOTE_LENGTH} characters.` }
  }
  if (BANNED_RE.test(body)) {
    return { ok: false, reason: 'Please keep it kind. Try different wording.' }
  }
  return { ok: true, body }
}

export function shouldHideNote(reportCount: number): boolean {
  return reportCount >= REPORT_HIDE_THRESHOLD
}
