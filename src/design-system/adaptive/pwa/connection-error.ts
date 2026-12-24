/**
 * The words browsers and React use when a response stops part way. Safari says
 * "Load failed", Chrome "network error" or "Failed to fetch", Firefox
 * "NetworkError"; React reports "Connection closed." (412 when minified) when
 * the page stream ends before its last row.
 */
const CONNECTION_FAILURE =
  /^(?:Load failed|Failed to fetch|network error|NetworkError when attempting|Error in input stream|The network connection was lost|The Internet connection appears to be offline|Connection closed\.?|Minified React error #412)/i

/**
 * Whether a page failed because its connection dropped, not because the server
 * or the page is broken. A server error carries a digest and never counts.
 */
export function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { digest, message } = error as { digest?: unknown; message?: unknown }
  if (digest) return false
  return typeof message === 'string' && CONNECTION_FAILURE.test(message)
}
