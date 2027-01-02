import { createProjectsClient } from '@876/projects'

import { pruneCached } from '../local-cache.js'
import {
  flushDueSessionUpdates,
  isRefusedSessionUpdate,
  SessionUpdateRefusedError,
} from '../session-updates.js'
import { withSavedPerson } from '../integration/credentials.js'
import { retryRejectedServiceToken } from '../integration/service-token-store.js'
import { cliClientIdentity } from '../version.js'
import { resolveDaemonCredentials } from './api.js'
import { createRetryAfterFetch } from './retry-after.js'

/** How often the daemon looks for a held update that fell due (a file read). */
export const SESSION_UPDATE_FLUSH_MS = 5_000
const SEND_TIMEOUT_MS = 10_000
/** Shared cache entries older than this belong to sessions long gone. */
const CACHE_KEEP_MS = 24 * 60 * 60_000
const PRUNE_EVERY_MS = 60 * 60_000

/** One pass: sends what hooks left pending on this machine and is now due. */
export async function flushPendingSessionUpdates(
  homeDir: string,
  fetchImpl: typeof fetch = createRetryAfterFetch()
): Promise<number> {
  const credentials = await resolveDaemonCredentials(homeDir)
  if (!credentials) return 0
  const { baseUrl, organizationId, actorUserId, credential } = credentials
  const fetcher = retryRejectedServiceToken(
    credential,
    withSavedPerson(actorUserId, fetchImpl)
  )
  return flushDueSessionUpdates(
    homeDir,
    organizationId,
    async (sessionId, input) => {
      const result = await createProjectsClient({
        baseUrl,
        credential,
        client: cliClientIdentity(),
        fetch: fetcher,
        agentSessionId: sessionId,
      }).agentSessions.update(organizationId, sessionId, input, {
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })
      if (!result.error) return
      if (isRefusedSessionUpdate(result.error.code))
        throw new SessionUpdateRefusedError(result.error.message)
      throw new Error(result.error.message)
    }
  )
}

/** Sends the last held update of every session when it falls due. */
export function startSessionUpdateFlush(
  homeDir: string,
  log: (message: string) => void,
  intervalMs = SESSION_UPDATE_FLUSH_MS
): () => void {
  let running = false
  let prunedAt = 0
  const timer = setInterval(() => {
    if (running) return
    running = true
    void flushPendingSessionUpdates(homeDir)
      .then(async () => {
        if (Date.now() - prunedAt < PRUNE_EVERY_MS) return
        prunedAt = Date.now()
        await pruneCached(homeDir, CACHE_KEEP_MS)
      })
      .catch((error: unknown) =>
        log(`session update flush failed: ${String(error)}`)
      )
      .finally(() => {
        running = false
      })
  }, intervalMs)
  timer.unref()
  return () => clearInterval(timer)
}
