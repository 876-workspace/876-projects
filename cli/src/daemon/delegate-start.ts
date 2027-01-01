import { existsSync } from 'node:fs'

import type { DelegateStartPayload } from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../env.js'
import type { DelegationApi } from './delegations.js'
import { delegationReader } from './independent.js'
import { markLaunchFailed } from './launch-confirmation.js'
import {
  delegateLaunchResult,
  launchRefusal,
  LaunchRefusedError,
  prepareRecipe,
  startRecipe,
  type LaunchRefusal,
} from './recipe-launch.js'

const DEPENDENCY_POLL_MS = 15_000

/** A daemon's answer to a start from another machine: what a launch there prints. */
export type DelegateStartAnswer =
  | ReturnType<typeof delegateLaunchResult>
  | {
      ok: true
      state: 'queued'
      executionId: string
      queuedReason: string
      after: string[]
      warnings: string[]
    }
  | ({ ok: false; executionId: string } & LaunchRefusal)

/**
 * Starts the launches other machines send here, through the same recipe as
 * `eight76 delegate` on this machine. A launch that waits for other workers is
 * answered as queued and started from here when they have finished.
 */
export function createDelegateStarter(options: {
  host: HostEnvironment
  machineLabel: () => Promise<string>
  log: (message: string) => void
  pollMs?: number
}) {
  const stopping = new AbortController()
  const waiting = new Map<string, Promise<void>>()

  const refuse = async (
    api: DelegationApi,
    executionId: string,
    error: unknown
  ): Promise<DelegateStartAnswer> => {
    const refusal = launchRefusal(error)
    await markLaunchFailed(api, executionId, null, refusal.error)
    return { ok: false, executionId, ...refusal }
  }

  const launch = async (
    api: DelegationApi,
    payload: DelegateStartPayload
  ): Promise<DelegateStartAnswer> => {
    try {
      const recipe = await prepareRecipe({
        api,
        executionId: payload.executionId,
        host: options.host,
        cwd: payload.cwd,
        runtime: 'rex',
        worktree: payload.worktree,
        worktreeSetup: payload.worktreeSetup,
        maxRuntimeMs: payload.maxRuntimeMs,
        grants: payload.grants,
        capabilities: payload.capabilities,
        ...(payload.install !== undefined ? { install: payload.install } : {}),
      })
      // The workers it waited for have finished, and may never have been here.
      const started = await startRecipe(api, options.host.homeDir, recipe, [])
      return delegateLaunchResult(recipe, started, true)
    } catch (error) {
      return refuse(api, payload.executionId, error)
    }
  }

  const sleep = () =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        stopping.signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, options.pollMs ?? DEPENDENCY_POLL_MS)
      stopping.signal.addEventListener('abort', done)
    })

  const launchAfter = async (
    api: DelegationApi,
    payload: DelegateStartPayload,
    after: string[]
  ) => {
    let pending = after
    while (pending.length) {
      await sleep()
      if (stopping.signal.aborted) {
        await markLaunchFailed(
          api,
          payload.executionId,
          null,
          `The daemon on ${await options.machineLabel()} stopped while this launch waited for ${pending.join(', ')}. Launch it again.`
        )
        return
      }
      const own = await readExecution(api, payload.executionId)
      if (own?.finishedAt) return
      pending = await unfinished(api, pending)
    }
    const answer = await launch(api, payload)
    if (!answer.ok)
      options.log(`${payload.executionId} did not start: ${answer.error}`)
  }

  return {
    async start(
      api: DelegationApi,
      payload: DelegateStartPayload
    ): Promise<DelegateStartAnswer> {
      const { executionId, cwd } = payload
      let after: string[]
      try {
        if (!existsSync(cwd))
          throw new LaunchRefusedError({
            kind: 'workspace-missing',
            error: `Working directory ${cwd} does not exist on ${await options.machineLabel()}.`,
            reason: 'invalid-config',
          })
        after = await unfinished(api, await recordedAfter(api, executionId))
      } catch (error) {
        return refuse(api, executionId, error)
      }
      if (!after.length) return launch(api, payload)
      waiting.set(
        executionId,
        launchAfter(api, payload, after)
          .catch((error: unknown) =>
            options.log(`${executionId} did not start: ${String(error)}`)
          )
          .finally(() => waiting.delete(executionId))
      )
      return {
        ok: true,
        state: 'queued',
        executionId,
        queuedReason: `waiting for ${after.join(', ')}`,
        after,
        warnings: [],
      }
    },
    /** Launches that wait for other workers; a restart now would lose them. */
    get waiting() {
      return waiting.size
    },
    async stop() {
      stopping.abort()
      await Promise.allSettled(waiting.values())
    },
  }
}

async function readExecution(api: DelegationApi, executionId: string) {
  const result = await api.projects.delivery.executions
    .retrieve(api.organizationId, executionId)
    .catch(() => null)
  return result?.data ?? null
}

/** `--after` is recorded with the execution when the delegation is created. */
async function recordedAfter(
  api: DelegationApi,
  executionId: string
): Promise<string[]> {
  const execution = await api.projects.delivery.executions.retrieve(
    api.organizationId,
    executionId
  )
  if (execution.error) throw new Error(execution.error.message)
  const reader = delegationReader(execution.data, executionId)
  if (!reader) return []
  const recorded = await api.projects.delivery.delegations.list(
    api.organizationId,
    reader,
    { taskId: executionId }
  )
  const snapshot = recorded.data?.data.find(
    (item) => item.executionId === executionId
  )
  if (!snapshot)
    throw new Error(
      `Could not read what ${executionId} waits for: ${recorded.error?.message ?? 'delegation was not found'}`
    )
  return snapshot.after ?? []
}

/** One that cannot be read counts as unfinished, so nothing starts too early. */
async function unfinished(
  api: DelegationApi,
  executionIds: string[]
): Promise<string[]> {
  const read = await Promise.all(
    executionIds.map(async (id) => ({
      id,
      done: Boolean((await readExecution(api, id))?.finishedAt),
    }))
  )
  return read.filter((item) => !item.done).map((item) => item.id)
}
