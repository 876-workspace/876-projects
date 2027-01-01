import type { ExecutionNotice } from '@876/projects/notices'
import type { DelegationApi } from './delegations.js'
import { sanitizeActivityText, sanitizeHarnessRefusal } from '@876/projects/agent-activity'
import type { ExitClassification } from './classify.js'
import type { StoppedLeftoverProcess } from './state.js'

export function formatLeftoverProcessesList(
  processes: readonly StoppedLeftoverProcess[]
): string {
  return processes
    .map((proc) => `${sanitizeActivityText(proc.name, 60) || 'process'} (pid ${proc.pid})`)
    .join(', ')
}

export function formatLeftoverProcessesNote(
  processes: readonly StoppedLeftoverProcess[]
): string {
  return `Leftover processes were left running after the leader exited and were stopped by the daemon: ${formatLeftoverProcessesList(processes)}.`
}

/** Every managed harness ends with the same parseable first line and evidence. */
export function formatEndNotice(input: {
  classification: ExitClassification
  account: string
  bucket: string
  run: string
  machine: string
  cwd: string
  executionId?: string
  changedFiles: number | null
  sharedTree?: boolean
  reportWritten: boolean
  outputTail: string
  attempts?: string[]
  leftoverProcesses?: readonly StoppedLeftoverProcess[]
}): string {
  const { classification: end } = input
  const safe = (value: string) => sanitizeActivityText(value, 300)
  const quota = end.quota
  const window = quota?.windowKind ? `${quota.windowKind}${quota.windowInferred ? '~' : ''}` : 'unknown'
  const reset = quota?.resetAt ? new Date(quota.resetAt * 1000).toISOString().replace(':00.000Z', 'Z') : 'unknown'
  const head = `876-ended: ${end.modelError ? 'invalid-model' : end.endClass} account=${safe(input.account)} bucket=${safe(input.bucket)}${end.endClass === 'quota' ? ` window=${window} resets=${reset}` : ''} run=${safe(input.run)} machine=${safe(input.machine)}`
  const lastLines = input.outputTail.split(/\r?\n/).filter((line) => line.trim()).slice(-3).map((line) => JSON.stringify(safe(line))).join(' | ')
  const evidence = end.modelError
    ? safe(end.endDetail ?? (lastLines || 'model rejected by harness'))
    : end.endClass === 'crash'
      ? lastLines || safe(end.endDetail ?? 'process ended')
      : end.endClass === 'quota' || end.endClass === 'auth'
        ? sanitizeHarnessRefusal(end.endDetail ?? lastLines)
        : safe(end.endDetail ?? (end.endClass === 'ok' ? 'process completed' : lastLines || 'process ended'))
  const resume = end.reportsUnknown
    ? 'Read its reports in Projects before you delegate again.'
    : end.endClass === 'ok'
    ? 'Review the report and changes.'
    : end.modelError
      ? 'Choose a model the harness supports, then delegate again.'
      : end.endClass === 'auth'
        ? `Sign in to ${safe(input.account)}, then delegate again.`
        : 'Resume: delegate again or wait; continue in the same worktree using the recovery report.'
  const attempts = input.attempts && input.attempts.length > 1
    ? `\nattempts: ${input.attempts.map((attempt) => safe(attempt)).join(' -> ')}`
    : ''
  const leftovers = input.leftoverProcesses?.length
    ? `\nleftover processes: ${safe(formatLeftoverProcessesNote(input.leftoverProcesses))}`
    : ''
  const changeCount = input.sharedTree
    ? 'shared folder'
    : input.changedFiles === null
      ? 'change count unavailable'
      : `${input.changedFiles} ${input.changedFiles === 1 ? 'file' : 'files'} changed`
  return `${head}${attempts}${input.executionId ? `\nexecution: ${safe(input.executionId)}` : ''}\nevidence: ${evidence}\nwork: worktree ${safe(input.cwd)} (${changeCount}), report ${end.reportsUnknown ? 'not known, because Projects could not be read' : input.reportWritten ? 'written' : 'not written'}. ${resume}${leftovers}`.slice(0, 2000)
}

/**
 * Hooks ask after every tool call while their session delegates. A report or
 * end this daemon delivers clears the cache, so local results are not held.
 */
export const DAEMON_NOTICES_CACHE_TTL_MS = 60_000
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
