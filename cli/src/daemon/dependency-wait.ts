import { FAILED_EXECUTION_STATUSES } from '@876/projects'

import type { DelegationApi } from './delegations.js'

export const DEPENDENCY_POLL_MS = 15_000
/** Without `--max-wait` a launch waits this long for the workers it follows. */
export const DEFAULT_MAX_WAIT_MS = 24 * 60 * 60_000

/** Why a launch stops waiting without starting. */
export class DependencyWaitError extends Error {
  constructor(
    readonly kind: 'dependency-failed' | 'max-wait' | 'cancelled',
    message: string
  ) {
    super(message)
    this.name = 'DependencyWaitError'
  }
}

const failedStatuses: readonly string[] = FAILED_EXECUTION_STATUSES

/**
 * The workers among `executionIds` that have not finished, asked of Projects so
 * that a worker on any machine counts. Throws when one of them failed or does
 * not exist. One that cannot be read counts as unfinished, so nothing starts
 * too early.
 */
export async function unfinishedWorkers(
  api: DelegationApi,
  executionIds: readonly string[]
): Promise<string[]> {
  const read = await Promise.all(
    executionIds.map(async (id) => ({
      id,
      result: await api.projects.delivery.executions
        .retrieve(api.organizationId, id)
        .catch(() => null),
    }))
  )
  const pending: string[] = []
  for (const { id, result } of read) {
    if (result?.error?.code === 'projects/execution-not-found')
      throw new DependencyWaitError(
        'dependency-failed',
        `Waiting for ${id} failed: it does not exist.`
      )
    const execution = result?.data
    if (!execution?.finishedAt) pending.push(id)
    else if (failedStatuses.includes(execution.status))
      throw new DependencyWaitError(
        'dependency-failed',
        `Waiting for ${id} failed: it ended ${execution.status}.`
      )
  }
  return pending
}

export type WaitClock = {
  now?: () => number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  pollMs?: number
}

export function abortableSleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve()
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
  })
}

/**
 * Returns once every worker named by `--after` has ended. Gives up after
 * `maxWaitMs`, and as soon as `signal` aborts.
 */
export async function waitForWorkers(
  input: WaitClock & {
    api: DelegationApi
    after: readonly string[]
    maxWaitMs?: number
    signal?: AbortSignal
    /** Asked before each later read; true ends the wait as cancelled. */
    cancelled?: () => Promise<boolean>
  }
): Promise<void> {
  const now = input.now ?? Date.now
  const sleep = input.sleep ?? abortableSleep
  const pollMs = input.pollMs ?? DEPENDENCY_POLL_MS
  const maxWaitMs = input.maxWaitMs ?? DEFAULT_MAX_WAIT_MS
  const deadline = now() + maxWaitMs
  let pending = [...input.after]
  const aborted = () =>
    new DependencyWaitError('cancelled', 'The launch was canceled.')
  for (;;) {
    if (input.signal?.aborted) throw aborted()
    if (pending.length) pending = await unfinishedWorkers(input.api, pending)
    if (!pending.length) return
    const left = deadline - now()
    if (left <= 0)
      throw new DependencyWaitError(
        'max-wait',
        `Gave up after waiting ${Math.round(maxWaitMs / 1000)}s for ${pending.join(', ')}.`
      )
    await sleep(Math.min(pollMs, left), input.signal)
    if (input.signal?.aborted || (await input.cancelled?.())) throw aborted()
  }
}
