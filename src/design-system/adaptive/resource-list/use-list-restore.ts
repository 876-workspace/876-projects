/**
 * Back restore for phone lists (D12). When a row is opened, the list's rows,
 * whether more remain and the scroll position are kept here, keyed by the
 * list's pathname and search. Coming back to the same key within ten minutes
 * starts the list from those rows instead of the first page.
 *
 * In memory only: at most five lists, the newest kept. Cleared on sign-out
 * and when the signed-in user changes, so one person's rows never show for
 * another.
 */

export type ListRestoreEntry<Row = unknown> = {
  rows: Row[]
  hasMore: boolean
  scrollY: number
}

type Stored = ListRestoreEntry & { savedAt: number }

export const LIST_RESTORE_MAX_ENTRIES = 5
export const LIST_RESTORE_TTL_MS = 10 * 60 * 1000

const entries = new Map<string, Stored>()
let owner: string | null = null

/** Keeps a list's state for back restore; the oldest entry goes past five. */
export function saveListRestore<Row>(
  key: string,
  entry: ListRestoreEntry<Row>,
  now = Date.now()
) {
  entries.delete(key)
  entries.set(key, { ...entry, savedAt: now })
  while (entries.size > LIST_RESTORE_MAX_ENTRIES) {
    const oldest = entries.keys().next().value
    if (oldest === undefined) break
    entries.delete(oldest)
  }
}

/** The kept state for a list, when it was saved in the last ten minutes. */
export function readListRestore<Row>(
  key: string,
  now = Date.now()
): ListRestoreEntry<Row> | null {
  const stored = entries.get(key)
  if (!stored) return null
  if (now - stored.savedAt > LIST_RESTORE_TTL_MS) {
    entries.delete(key)
    return null
  }
  return {
    rows: stored.rows as Row[],
    hasMore: stored.hasMore,
    scrollY: stored.scrollY,
  }
}

/** Forgets every kept list: on sign-out. */
export function clearListRestore() {
  entries.clear()
}

/** Forgets every kept list when the signed-in user is not the last one seen. */
export function syncListRestoreOwner(userId: string | null) {
  if (userId === owner) return
  owner = userId
  entries.clear()
}

/** The key a list is kept under: its pathname and search. */
export function listRestoreKey(pathname: string, search: string) {
  return search ? `${pathname}?${search}` : pathname
}
