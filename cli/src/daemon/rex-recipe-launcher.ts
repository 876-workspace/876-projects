import { readFile, unlink } from 'node:fs/promises'

import type { ProjectsClient } from '@876/projects'

import { machineId } from './machine.js'
import { RexClient } from '../runtimes/rex-client.js'
import { runInRex } from '../runtimes/rex-runner.js'

export class RexUnavailableError extends Error {
  readonly reason: string

  constructor(message: string) {
    const reason = message.replace(
      ' Retry with --runtime none to run the worker without Rex.',
      ''
    )
    super(`${reason} Retry with --runtime none to run the worker without Rex.`)
    this.name = 'RexUnavailableError'
    this.reason = reason
  }
}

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
  projects: Pick<ProjectsClient, 'delivery'>
  organizationId: string
}

export type RecordRexBindingInput = {
  projects: Pick<ProjectsClient, 'delivery'>
  organizationId: string
  homeDir: string
  executionId: string
  blockRef: string
  pid: number | null
}

export type StartRexRecipeResult = {
  blockRef: string
  pid: number | null
}

export type RecordRexBindingResult = {
  machineId: string | null
}

export type LaunchRexRecipeResult = {
  blockRef: string
  pid: number | null
  machineId: string | null
}

function unavailableReason(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : String(error)
}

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
      environment = JSON.parse(await readFile(input.envFile, 'utf8'))
    } else {
      environment = input.env ?? {}
    }
    const client = input.client ?? new RexClient()
    try {
      return await runInRex(
        {
          executionId,
          label,
          cwd,
          command,
          env: environment,
          after,
        },
        client
      )
    } catch (error) {
      throw new RexUnavailableError(`Rex is unavailable: ${unavailableReason(error)}`)
    }
  } finally {
    if (input.envFile) await unlink(input.envFile).catch(() => undefined)
  }
}

/** Records the runtime binding for a Rex block that has already started. */
export async function recordRexBinding(
  input: RecordRexBindingInput
): Promise<RecordRexBindingResult> {
  const { projects, organizationId, homeDir, executionId, blockRef, pid } = input
  const machine = await machineId(homeDir)
  await projects.delivery.delegation.runtimeUpdate(
    organizationId,
    executionId,
    {
      provider: 'rex',
      authority: 'projects',
      runtimeStatus: 'running',
      threadRef: blockRef,
      ...(pid ? { pid } : {}),
      ...(machine ? { machineId: machine } : {}),
      metadata: { rexRef: blockRef },
    }
  )
  return { machineId: machine }
}

/**
 * Starts a launch recipe in Rex and records the runtime binding.
 */
export async function launchRexRecipe(
  input: LaunchRexRecipeInput
): Promise<LaunchRexRecipeResult> {
  const started = await startRexRecipe(input)
  const { machineId } = await recordRexBinding({ ...input, ...started })
  return { ...started, machineId }
}
