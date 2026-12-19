'use client'

import { useEffect } from 'react'

export const CHUNK_RELOAD_KEY = '876_chunk_reload'

const CHUNK_FAILURE =
  /ChunkLoadError|Loading (?:CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i

/**
 * A request for a script that a newer deploy removed: webpack's
 * `ChunkLoadError`, its "Loading chunk … failed" message, or a failed
 * dynamic import in the browser's own words.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { name, message } = error as { name?: unknown; message?: unknown }
  return (
    name === 'ChunkLoadError' ||
    (typeof message === 'string' && CHUNK_FAILURE.test(message))
  )
}

/**
 * Reloads once for a missing chunk, so an open tab picks up the new deploy
 * instead of showing an error page. The flag carries the build id: after the
 * reload the same build will not reload again, and a later deploy can.
 * Returns true when it reloads.
 */
export function reloadOnceForChunkError(
  error: unknown,
  buildId: string = process.env.NEXT_PUBLIC_BUILD_ID ?? 'unknown',
  reload: () => void = () => window.location.reload()
): boolean {
  if (!isChunkLoadError(error)) return false
  let session: Storage
  try {
    session = window.sessionStorage
  } catch {
    return false
  }
  if (session.getItem(CHUNK_RELOAD_KEY) === buildId) return false
  session.setItem(CHUNK_RELOAD_KEY, buildId)
  reload()
  return true
}

/** For an error boundary: reload once when `error` is a missing chunk. */
export function useReloadOnChunkError(error: unknown) {
  useEffect(() => {
    reloadOnceForChunkError(error)
  }, [error])
}
