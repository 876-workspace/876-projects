import { unlink } from 'node:fs/promises'

import {
  DelegationRejectedError,
  type DelegationRejectReason,
} from '@876/projects'

import { discardWorkerPrompt } from '../harnesses/worker-prompt-input.js'
import { RexLaunchError } from '../runtimes/rex-runner.js'
import type { DelegationApi } from './delegations.js'
import { DependencyWaitError } from './dependency-wait.js'
import { endNotStoredLine, storeLaunchEnd } from './launch-confirmation.js'
import {
  buildLaunchRecipe,
  LaunchRecipeError,
  type PreparedLaunchRecipe,
} from './launch-recipe.js'
import {
  launchRexRecipe,
  type LaunchRexRecipeResult,
} from './rex-recipe-launcher.js'

export const T3_REFUSAL = {
  kind: 'runtime-not-launchable',
  error: 'T3 recipes run in T3: open the recipe there.',
} as const

/** What a refused launch prints, and what a daemon answers for one. */
export type LaunchRefusal = {
  kind: string
  error: string
  reason?: DelegationRejectReason
}

/** A launch that was refused for a reason with a kind of its own. */
export class LaunchRefusedError extends Error {
  constructor(readonly refusal: LaunchRefusal) {
    super(refusal.error)
    this.name = 'LaunchRefusedError'
  }
}

export function launchRefusal(error: unknown): LaunchRefusal {
  if (error instanceof LaunchRefusedError) return error.refusal
  if (error instanceof RexLaunchError)
    return { kind: error.kind, error: error.hint }
  if (error instanceof LaunchRecipeError)
    return { kind: error.code, error: error.message, reason: error.reason }
  if (error instanceof DelegationRejectedError)
    return { kind: error.reason, error: error.message, reason: error.reason }
  if (error instanceof DependencyWaitError)
    return { kind: error.kind, error: error.message }
  return {
    kind: 'recipe-failed',
    error: error instanceof Error ? error.message : String(error),
  }
}

async function recordStartupFailure(
  api: DelegationApi,
  executionId: string,
  endDetail: string
) {
  return storeLaunchEnd(() =>
    api.projects.delivery.delegation.runtimeUpdate(
      api.organizationId,
      executionId,
      {
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
        endDetail,
        endClass: 'crash',
      }
    )
  )
}

/** Builds the recipe of a created execution, and ends that execution when it cannot. */
export async function prepareRecipe(
  input: Parameters<typeof buildLaunchRecipe>[0]
): Promise<PreparedLaunchRecipe> {
  try {
    return await buildLaunchRecipe(input)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    const stored = await recordStartupFailure(
      input.api,
      input.executionId,
      `Recipe preflight failed: ${detail}`.slice(0, 900)
    )
    // The same error, so that its kind and reason reach the caller.
    if (!stored.ok && error instanceof Error)
      error.message = `${error.message} ${endNotStoredLine(input.executionId, stored.error)}`
    throw error
  }
}

/** Starts a prepared recipe in Rex on this machine. */
export async function startRecipe(
  api: DelegationApi,
  homeDir: string,
  recipe: PreparedLaunchRecipe
): Promise<LaunchRexRecipeResult> {
  switch (recipe.runtime) {
    case 'rex':
      return launchRexRecipe({
        projects: api.projects,
        organizationId: api.organizationId,
        homeDir,
        executionId: recipe.executionId,
        label: recipe.label,
        cwd: recipe.cwd,
        command: recipe.command,
        envFile: recipe.envFile,
      })
    case 't3':
      await unlink(recipe.envFile).catch(() => undefined)
      await discardWorkerPrompt(recipe.command)
      await recordStartupFailure(api, recipe.executionId, T3_REFUSAL.error)
      throw new LaunchRefusedError(T3_REFUSAL)
    default: {
      const unreachable: never = recipe.runtime
      throw new Error(`Unhandled recipe runtime: ${String(unreachable)}`)
    }
  }
}

/**
 * The launch result `eight76 delegate` prints: what a caller acts on. The
 * fleet usage readings and checks behind the recipe come only with --usage; a
 * failed quota check is a one-line warning.
 */
export function delegateLaunchResult(
  recipe: PreparedLaunchRecipe,
  started: Pick<
    LaunchRexRecipeResult,
    'blockRef' | 'pid' | 'machineId' | 'bindingRecorded'
  >,
  usage: boolean
) {
  const quota = recipe.checks.find(
    (check) => check.name === 'quota' && !check.ok
  )?.message
  return {
    ok: true as const,
    state: 'running' as const,
    executionId: recipe.executionId,
    label: recipe.label,
    machine: recipe.machine,
    machineId: started.machineId,
    route: recipe.route,
    cwd: recipe.cwd,
    ...(recipe.after.length ? { after: recipe.after } : {}),
    blockRef: started.blockRef,
    pid: started.pid,
    bindingPending: !started.bindingRecorded,
    warnings: [
      ...(quota && !recipe.warnings.includes(quota) ? [quota] : []),
      ...recipe.warnings,
    ],
    ...(usage ? { checks: recipe.checks, advice: recipe.advice } : {}),
  }
}
