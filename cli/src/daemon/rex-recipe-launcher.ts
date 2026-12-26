import { readFile, unlink } from 'node:fs/promises'

import type { ProjectsClient } from '@876/projects'

import { discardWorkerPrompt } from '../harnesses/worker-prompt-input.js'
import { discardLaunchRecord } from './launch/launch-record.js'
import { machineId } from './machine.js'
import { RexClient } from '../runtimes/rex-client.js'
import { RexLaunchError, runInRex } from '../runtimes/rex-runner.js'

export type StartRexRecipeInput = {
  homeDir: string
  executionId: string
  label: string
  cwd: string
  command: string[]
  envFile?: string
  env?: Record<string, string>
  after?: string[]
  client?: RexClient
}

export type LaunchRexRecipeInput = StartRexRecipeInput & {
  projects: Pick<ProjectsClient, 'delivery' | 'runtime'>
  organizationId: string
  retryDelaysMs?: readonly number[]
  sleep?: (ms: number) => Promise<void>
}

export type RecordRexBindingInput = {
  projects: Pick<ProjectsClient, 'delivery'>
  organizationId: string
  homeDir: string
  executionId: string
  blockRef: string
  pid: number | null
  harness?: string | null
  model?: string | null
  /** Waits between retries of the binding update. */
  retryDelaysMs?: readonly number[]
  sleep?: (ms: number) => Promise<void>
}

export type StartRexRecipeResult = {
  blockRef: string
  pid: number | null
}

export type RecordRexBindingResult =
  | { machineId: string | null; bindingRecorded: true }
  | { machineId: string | null; bindingRecorded: false; error: string }

export type LaunchRexRecipeResult = StartRexRecipeResult & {
  machineId: string | null
  bindingRecorded: boolean
  /** Why the binding was not recorded; set only when `bindingRecorded` is false. */
  bindingError?: string
}

const BINDING_RETRY_DELAYS_MS = [500, 2000, 5000] as const

/**
 * Starts a launch recipe in Rex. The recipe's private environment file is
 * removed afterward whether startup succeeds or fails.
 */
export async function startRexRecipe(
  input: StartRexRecipeInput
): Promise<StartRexRecipeResult> {
  const { executionId, label, cwd, command, after } = input
  try {
    let environment: Record<string, string>
    if (input.envFile) {
      try {
        environment = JSON.parse(await readFile(input.envFile, 'utf8'))
      } catch (error) {
        throw new RexLaunchError(
          'environment-invalid',
          `Could not read the recipe environment: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        )
      }
    } else {
      environment = input.env ?? {}
    }
    return await runInRex(
      {
        executionId,
        label,
        cwd,
        command,
        env: environment,
        after,
        homeDir: input.homeDir,
      },
      input.client ?? new RexClient()
    )
  } catch (error) {
    await discardWorkerPrompt(command)
    throw error
  } finally {
    if (input.envFile) await unlink(input.envFile).catch(() => undefined)
  }
}

/**
 * Records the runtime binding for a Rex block that has already started. The
 * update sets the same fields every time, so a failed attempt is retried. When
 * every attempt fails the worker is still running: the result says so instead
 * of throwing.
 */
export async function recordRexBinding(
  input: RecordRexBindingInput
): Promise<RecordRexBindingResult> {
  const {
    projects,
    organizationId,
    homeDir,
    executionId,
    blockRef,
    pid,
    harness,
    model,
  } = input
  const delays = input.retryDelaysMs ?? BINDING_RETRY_DELAYS_MS
  const sleep =
    input.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const machine = await machineId(homeDir)
  const update = {
    provider: 'rex',
    authority: 'projects',
    runtimeStatus: 'running',
    threadRef: blockRef,
    ...(pid ? { pid } : {}),
    ...(machine ? { machineId: machine } : {}),
    ...(harness ? { harness } : {}),
    ...(model && model !== 'default' ? { model } : {}),
    metadata: { rexRef: blockRef },
  } as const
  let failure = ''
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    if (attempt > 0) await sleep(delays[attempt - 1]!)
    try {
      const result = await projects.delivery.delegation.runtimeUpdate(
        organizationId,
        executionId,
        update
      )
      if (!result?.error) return { machineId: machine, bindingRecorded: true }
      failure = result.error.message || String(result.error)
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
  }
  return { machineId: machine, bindingRecorded: false, error: failure }
}

/**
 * Starts a launch recipe in Rex and records the runtime binding.
 */
export async function launchRexRecipe(
  input: LaunchRexRecipeInput
): Promise<LaunchRexRecipeResult> {
  const started = await startRexRecipe(input).catch(async (error: unknown) => {
    const detail =
      error instanceof RexLaunchError
        ? `${error.kind}: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error)
    // No block means no forwarder, so the launcher revokes the telemetry.
    await discardLaunchRecord({
      homeDir: input.homeDir,
      executionId: input.executionId,
      revoke: (id) =>
        input.projects.runtime.revokeObserverCredential(
          input.organizationId,
          id
        ),
    })
    await input.projects.delivery.delegation
      .runtimeUpdate(input.organizationId, input.executionId, {
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
        endDetail: detail.slice(0, 900),
        endClass: 'crash',
      })
      .catch(() => undefined)
    throw error
  })
  const binding = await recordRexBinding({ ...input, ...started })
  return {
    ...started,
    machineId: binding.machineId,
    bindingRecorded: binding.bindingRecorded,
    ...(binding.bindingRecorded ? {} : { bindingError: binding.error }),
  }
}
