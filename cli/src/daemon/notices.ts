import type { ExecutionNotice } from '@876/projects/notices'
import type { DelegationApi } from './delegations.js'

export const DAEMON_NOTICES_CACHE_TTL_MS = 10_000
const DEFAULT_FETCH_TIMEOUT_MS = 1_500
const MAX_CACHED_EXECUTIONS = 200

export interface DaemonNoticesCacheOptions {
  now?: () => number
  ttlMs?: number
  fetchTimeoutMs?: number
}

interface CachedNoticesEntry {
  timestamp: number
  notices: ExecutionNotice[]
}

export function createDaemonNoticesCache(
  getApi: () => Promise<DelegationApi | null>,
  options: DaemonNoticesCacheOptions = {}
) {
  const now = options.now ?? Date.now
  const ttlMs = options.ttlMs ?? DAEMON_NOTICES_CACHE_TTL_MS
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
  const cache = new Map<string, CachedNoticesEntry>()

  function pruneCache(key: string, entry: CachedNoticesEntry) {
    if (cache.size >= MAX_CACHED_EXECUTIONS) {
      const oldestKey = cache.keys().next().value
      if (oldestKey) cache.delete(oldestKey)
    }
    cache.set(key, entry)
  }

  return {
    async unseen(executionId: string): Promise<{ notices: ExecutionNotice[] }> {
      const cached = cache.get(executionId)
      const currentTime = now()
      if (cached && currentTime - cached.timestamp < ttlMs) {
        return { notices: cached.notices }
      }

      const api = await getApi()
      if (!api) {
        return { notices: cached?.notices ?? [] }
      }

      try {
        const response = await api.projects.delivery.executions.notices.list(
          api.organizationId,
          executionId,
          {
            unseen: true,
            limit: 20,
            signal: AbortSignal.timeout(fetchTimeoutMs),
          }
        )
        if (response.error) {
          return { notices: cached?.notices ?? [] }
        }
        const notices = response.data?.data ?? []
        pruneCache(executionId, { timestamp: currentTime, notices })
        return { notices }
      } catch {
        return { notices: cached?.notices ?? [] }
      }
    },

    async seen(
      executionId: string,
      ids: string[]
    ): Promise<{ seen: string[]; count: number }> {
      const cached = cache.get(executionId)
      if (cached) {
        const seenSet = new Set(ids)
        cached.notices = cached.notices.filter(
          (notice) => !seenSet.has(notice.id)
        )
      }

      const api = await getApi()
      if (!api) {
        return { seen: [], count: 0 }
      }

      try {
        const response = await api.projects.delivery.executions.notices.seen(
          api.organizationId,
          executionId,
          { ids },
          { signal: AbortSignal.timeout(fetchTimeoutMs) }
        )
        if (response.error) {
          return { seen: [], count: 0 }
        }
        return { seen: response.data.seen, count: response.data.count }
      } catch {
        return { seen: [], count: 0 }
      }
    },

    clear() {
      cache.clear()
    },
  }
}

export type DaemonNoticesCache = ReturnType<typeof createDaemonNoticesCache>
