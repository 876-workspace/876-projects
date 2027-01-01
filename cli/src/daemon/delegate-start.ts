import { existsSync } from 'node:fs'

import type { DelegateStartPayload } from '@876/projects/agent-daemon'

import { describeApiError } from '../api-error.js'
import { claimContext } from '../claim-context.js'
import type { HostEnvironment } from '../env.js'
import type { DelegationApi } from './delegations.js'
import {
  DependencyWaitError,
  unfinishedWorkers,
  waitForWorkers,
} from './dependency-wait.js'
import { delegationReader } from './independent.js'
import { endNotStoredLine, markLaunchFailed } from './launch-confirmation.js'
import {
  delegateLaunchResult,
  launchRefusal,
  LaunchRefusedError,
  prepareRecipe,
  startRecipe,
  type LaunchRefusal,
} from './recipe-launch.js'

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

type Start = {
  controller: AbortController
  /** A Rex block runs for it, so only Rex can stop it now. */
  blockStarted: boolean
  done: Promise<void>
}

/**
 * Starts the launches other machines send here, through the same recipe as
 * `eight76 delegate` on this machine. A launch that waits for other workers is
 * answered as queued and started from here when they have finished.
 */
export function createDelegateStarter(options: {
  host: HostEnvironment
  machineLabel: () => Promise<string>
  log: (message: string) => void
  /** Hands a started block to the forwarder without waiting for its event. */
  onStarted?: (
    blockRef: string,
    executionId: string,
    pid: number | null
  ) => Promise<void>
  pollMs?: number
}) {
  const stopping = new AbortController()
  const waiting = new Map<string, Promise<void>>()
  /** Launches that can still be canceled here. */
  const starts = new Map<string, Start>()

  const refuse = async (
    api: DelegationApi,
    executionId: string,
    error: unknown
  ): Promise<DelegateStartAnswer> => {
    const refusal = launchRefusal(error)
    const stored = await markLaunchFailed(api, executionId, null, refusal.error)
    return {
      ok: false,
      executionId,
      ...refusal,
      ...(stored.ok
        ? {}
        : {
            error: `${refusal.error} ${endNotStoredLine(executionId, stored.error)}`,
          }),
    }
  }

  const launch = async (
    api: DelegationApi,
    payload: DelegateStartPayload,
    start: Start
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
        maxWaitMs: payload.maxWaitMs,
        signal: start.controller.signal,
        grants: payload.grants,
        capabilities: payload.capabilities,
        ...(payload.install !== undefined ? { install: payload.install } : {}),
      })
      const started = await startRecipe(api, options.host.homeDir, recipe)
      start.blockStarted = true
      await options
        .onStarted?.(started.blockRef, payload.executionId, started.pid)
        .catch((error: unknown) =>
          options.log(
            `${payload.executionId} was not handed to the forwarder: ${String(error)}`
          )
        )
      return delegateLaunchResult(recipe, started, true)
    } catch (error) {
      return refuse(api, payload.executionId, error)
    }
  }

  const launchAfter = async (
    api: DelegationApi,
    payload: DelegateStartPayload,
    after: string[],
    start: Start
  ) => {
    const { executionId } = payload
    try {
      await waitForWorkers({
        api,
        after,
        maxWaitMs: payload.maxWaitMs,
        signal: AbortSignal.any([stopping.signal, start.controller.signal]),
        ...(options.pollMs ? { pollMs: options.pollMs } : {}),
        cancelled: async () =>
          Boolean((await readExecution(api, executionId))?.finishedAt),
      })
    } catch (error) {
      if (stopping.signal.aborted) {
        await markLaunchFailed(
          api,
          executionId,
          null,
          `The daemon on ${await options.machineLabel()} stopped while this launch waited for ${after.join(', ')}. Launch it again.`
        )
        return
      }
      // A canceled launch has ended already.
      if (error instanceof DependencyWaitError && error.kind === 'cancelled')
        return
      const refused = await refuse(api, executionId, error)
      if (!refused.ok)
        options.log(`${executionId} did not start: ${refused.error}`)
      return
    }
    const answer = await launch(api, payload, start)
    if (!answer.ok) options.log(`${executionId} did not start: ${answer.error}`)
  }

  /**
   * Adds this machine's repository and branch to the Issue claim made where
   * the launch was sent from, which could not know them.
   */
  const claimLocation = async (
    api: DelegationApi,
    { executionId, cwd }: DelegateStartPayload
  ) => {
    const location = await claimContext(options.host.homeDir, cwd)
    if (!location.repository) return
    const claimed = await api.projects.agentSessions.claimLocation(
      api.organizationId,
      executionId,
      { ...location, repository: location.repository }
    )
    if (claimed.error)
      throw new LaunchRefusedError({
        kind: claimed.error.code ?? 'claim-refused',
        error: describeApiError(claimed.error),
        reason: 'invalid-config',
      })
  }

  return {
    async start(
      api: DelegationApi,
      payload: DelegateStartPayload
    ): Promise<DelegateStartAnswer> {
      const { executionId, cwd } = payload
      let finish!: () => void
      const start: Start = {
        controller: new AbortController(),
        blockStarted: false,
        done: new Promise<void>((resolve) => (finish = resolve)),
      }
      starts.set(executionId, start)
      const end = () => {
        starts.delete(executionId)
        finish()
      }
      let queued = false
      try {
        let after: string[]
        try {
          if (!existsSync(cwd))
            throw new LaunchRefusedError({
              kind: 'workspace-missing',
              error: `Working directory ${cwd} does not exist on ${await options.machineLabel()}.`,
              reason: 'invalid-config',
            })
          await claimLocation(api, payload)
          after = await unfinishedWorkers(
            api,
            await recordedAfter(api, executionId)
          )
        } catch (error) {
          return await refuse(api, executionId, error)
        }
        if (!after.length) return await launch(api, payload, start)
        queued = true
        waiting.set(
          executionId,
          launchAfter(api, payload, after, start)
            .catch((error: unknown) =>
              options.log(`${executionId} did not start: ${String(error)}`)
            )
            .finally(() => {
              waiting.delete(executionId)
              end()
            })
        )
        return {
          ok: true,
          state: 'queued',
          executionId,
          queuedReason: `waiting for ${after.join(', ')}`,
          after,
          warnings: [],
        }
      } finally {
        if (!queued) end()
      }
    },
    /**
     * Stops a launch that has not started a block yet, waiting or installing.
     * False when there is none, so that the caller stops the running worker.
     */
    async cancel(executionId: string): Promise<boolean> {
      const start = starts.get(executionId)
      if (!start) return false
      start.controller.abort()
      await start.done
      return !start.blockStarted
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
