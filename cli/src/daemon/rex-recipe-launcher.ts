import { readFile, unlink } from 'node:fs/promises'

import type { ProjectsClient } from '@876/projects'

import { machineConfig, machineId } from './machine.js'
import { RexClient } from '../runtimes/rex-client.js'
import { runInRex } from '../runtimes/rex-runner.js'

export class RexUnavailableError extends Error {
  constructor(message: string) {
    super(`${message} Retry with --runtime none to run the worker without Rex.`)
    this.name = 'RexUnavailableError'
  }
}

export type LaunchRexRecipeInput = {
  projects: Pick<ProjectsClient, 'delivery'>
  organizationId: string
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
 * Starts a launch recipe in Rex and records the runtime binding. The recipe's
 * private environment file is consumed by the block and removed afterward.
 */
export async function launchRexRecipe(
  input: LaunchRexRecipeInput
): Promise<LaunchRexRecipeResult> {
  const { projects, organizationId, homeDir, executionId, label, cwd, command, after } = input
  await machineConfig(homeDir)
  const client = input.client ?? new RexClient()
  let environment: Record<string, string>
  let started
  try {
    if (input.envFile) {
      environment = JSON.parse(await readFile(input.envFile, 'utf8'))
    } else {
      environment = input.env ?? {}
    }
    if (input.envFile) await unlink(input.envFile).catch(() => undefined)
    started = await runInRex(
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
    if (input.envFile) await unlink(input.envFile).catch(() => undefined)
    throw new RexUnavailableError(`Rex is unavailable: ${unavailableReason(error)}`)
  }

  const machine = await machineId(homeDir)
  await projects.delivery.delegation.runtimeUpdate(
    organizationId,
    executionId,
    {
      provider: 'rex',
      authority: 'projects',
      runtimeStatus: 'running',
      threadRef: started.blockRef,
      ...(started.pid ? { pid: started.pid } : {}),
      ...(machine ? { machineId: machine } : {}),
      metadata: { rexRef: started.blockRef },
    }
  )
  return { ...started, machineId: machine }
}
