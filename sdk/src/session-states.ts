/**
 * Rules for the state a machine reports about its agent sessions. The machine
 * and the server both use them, so it runs in Node and in a Cloudflare Worker.
 */

export const SESSION_STATE_EVERY_MS = 60_000
export const SESSION_STATE_OLD_AFTER_MS = 180_000
export const SESSION_STATE_LIMITS = {
  sessions: 100,
  todos: 200,
  title: 300,
} as const

export type ReportedTodo = {
  /** The id the tool gives the entry, else its position as text. */
  key: string
  title: string
  status: 'pending' | 'in_progress' | 'done' | 'skipped'
}

// A second pass must give the same text, or the two sides get two fingerprints:
// so the end is trimmed again after the cut.
function normalizeTitle(title: string): string {
  const text = title.replace(/\s+/g, ' ').trim()
  const max = SESSION_STATE_LIMITS.title
  if (text.length <= max) return text
  const last = text.charCodeAt(max - 1)
  const splitsPair = last >= 0xd800 && last <= 0xdbff
  return text.slice(0, splitsPair ? max - 1 : max).trimEnd()
}

/** Titles in one form, entries without a title left out, order kept. */
export function normalizeTodos(todos: readonly ReportedTodo[]): ReportedTodo[] {
  return todos.flatMap(({ key, title, status }) => {
    const clean = normalizeTitle(title)
    return clean ? [{ key, title: clean, status }] : []
  })
}

/** SHA-256 in hex of the normalized keys, titles and statuses. */
export async function todosFingerprint(
  todos: readonly ReportedTodo[]
): Promise<string> {
  const text = JSON.stringify(
    normalizeTodos(todos).map(({ key, title, status }) => [key, title, status])
  )
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}
