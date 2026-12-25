import type { ListLoadError, ListStateKind } from './types'

const ACCESS_CODE = /forbidden|permission|access-denied|not-authorized/

/**
 * The state a list shows instead of rows (D12), or null when it has rows.
 * A failed first load reads as offline when the device is offline, as no
 * access when Core refused the viewer, and as an error otherwise. No rows
 * read as no results when a filter or search is applied.
 */
export function chooseListState({
  error,
  count,
  filtered,
  online = true,
}: {
  error: ListLoadError | null
  count: number
  filtered: boolean
  online?: boolean
}): ListStateKind | null {
  if (error) {
    // A cancelled request (a newer search replaced it) is not a failure.
    if (error.code === 'request/cancelled') return null
    // The transport's own verdict counts as much as the browser's flag.
    if (!online || error.code === 'network/offline') return 'offline'
    if (error.code && ACCESS_CODE.test(error.code)) return 'access'
    return 'error'
  }
  if (count > 0) return null
  return filtered ? 'no-results' : 'empty'
}

/** Whether the browser says it is online; true on the server. */
export function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}
