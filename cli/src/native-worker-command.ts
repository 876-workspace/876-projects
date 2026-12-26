import type { AgentTypeDefinition } from '@876/projects/agent-types'
import { readOnlyLaunch } from './daemon/launch/agent-type.js'
import { BRIEF_ENV, PARENT_SESSION_ENV } from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  buildLaunchPreamble,
  type WorkerPreambleParams,
} from './daemon/launch/worker-prompt.js'
import { launchSessionId } from './daemon/launch/native-session.js'
import {
  CHILD_SCOPED_VARS,
  STRIPPED_ORCHESTRATOR_VARS,
} from './daemon/child-env.js'
import {
  ACCOUNT_CONFIG_VARIABLES,
  readAccountsConfig,
} from './daemon/accounts.js'
import {
  LaunchTargetError,
  resolveLaunchTarget,
  type LaunchRoute,
} from './daemon/launch-target.js'
import { headlessInstallEnv, ROOT_SANDBOX_ENV } from './daemon/root-sandbox.js'
import type { HostEnvironment } from './env.js'
import { workerPromptInput } from './harnesses/worker-prompt-input.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { findBinary } from './harnesses/shared.js'
import {
  buildDelegatedHarnessCommand,
  headlessAccessFor,
} from './harnesses/command.js'
import {
  profileAccess,
  unverifiedAccessMessage,
} from './daemon/delegation-access.js'

export type NativeWorkerTarget = {
  route?: string
  harness?: string
  account?: string
  model?: string
  effort?: string
}

/** The command cannot be built without choosing an access the caller did not give. */
export class NativeWorkerAccessError extends Error {}

export type NativeWorkerCommandInput = {
  env: HostEnvironment
  brief: WorkerPreambleParams['brief']
  cwd: string
  continuationNote?: string | null
  /** The launch's agent type; decides the instructions. */
  type: AgentTypeDefinition
  parentExecutionId: string
  taskId: string
  /** What the caller asked for. */
  target?: NativeWorkerTarget
  /** Access the caller chose with `--access`; without it the route's own profile decides. */
  access?: 'standard' | 'trusted'
  /** The route the server chose for the child, when it chose one. */
  routed?: { harness?: string; model?: string }
  onWarning?: (warning: string) => void
}

const quote = (word: string) =>
  /^[A-Za-z0-9_@%+=:,./-]+$/.test(word)
    ? word
    : `'${word.replaceAll("'", `'\\''`)}'`

/**
 * A headless, runnable command for the worker the daemon would have launched:
 * the target's harness (else the server-routed one, else the first local
 * profile's) with the worker preamble as its prompt. Returns null when no
 * harness can be determined.
 */
export async function buildNativeWorkerCommand(
  input: NativeWorkerCommandInput
): Promise<string | null> {
  const requested = input.target?.harness
    ? input.target
    : { ...input.routed, ...input.target }
  const harness = requested?.harness && launchHarnessId(requested.harness)
  let route: LaunchRoute
  try {
    const availableHarnesses = (
      await Promise.all(
        Object.entries(HARNESS_LAUNCH_PROFILES).map(async ([id, config]) =>
          (await findBinary(input.env, config.binaries)) ? id : null
        )
      )
    ).filter((id): id is string => id !== null)
    const resolved = resolveLaunchTarget({
      target: { ...requested, ...(harness ? { harness } : {}) },
      accounts: await readAccountsConfig(input.env.homeDir),
      availableHarnesses,
      homeDir: input.env.homeDir,
    })
    for (const warning of resolved.warnings) input.onWarning?.(warning)
    route = resolved.route
  } catch (error) {
    if (error instanceof LaunchTargetError) return null
    throw error
  }
  if (!launchHarnessId(route.harness) || route.runtime === 't3') return null

  const access = profileAccess(route, input.access)
  if (!access)
    throw new NativeWorkerAccessError(
      unverifiedAccessMessage(
        'the local 876 daemon is not reachable',
        route.instanceId ?? route.harness,
        true
      )
    )
  const command = buildDelegatedHarnessCommand(
    {
      taskId: input.taskId,
      briefId: input.brief.id,
      harness: route.harness,
      model: route.omitModelFlag ? undefined : route.rawModelIdentifier,
      omitModelFlag: route.omitModelFlag,
      effort:
        route.rawModelIdentifier === route.model ? route.effort : undefined,
      access:
        access === 'standard' ? 'standard' : headlessAccessFor(route.harness),
      ...(readOnlyLaunch(input.type, route.harness).readOnly
        ? { readOnly: true }
        : {}),
    },
    buildLaunchPreamble({
      type: input.type,
      brief: input.brief,
      cwd: input.cwd,
      continuationNote: input.continuationNote,
      harness: route.harness,
    }),
    // No daemon here, so no telemetry, but the session still has a known id.
    { nativeSessionId: launchSessionId(route.harness) }
  )
  input.onWarning?.(
    `Worker preferences cannot be verified for the native fallback; using ${access} access ${input.access ? 'as requested with --access' : "from the route's own profile in ~/.876/accounts.json"}.`
  )
  const installEnv = headlessInstallEnv({ ...route, access })
  // The fallback prints a shell command. Only expose installation paths and
  // the root sandbox setting, since other route variables can hold secrets.
  const installKeys = new Set([
    'HOME',
    'PATH',
    ACCOUNT_CONFIG_VARIABLES[route.harness],
  ])
  const installEnvPairs = Object.entries(installEnv)
    .filter(([name]) => installKeys.has(name))
    .map(([name, value]) => `${name}=${quote(value)}`)
  const workerCommand = await workerPromptInput(
    command,
    route.harness,
    input.env.homeDir
  )
  return [
    'env',
    ...[
      ...CHILD_SCOPED_VARS,
      ...STRIPPED_ORCHESTRATOR_VARS,
      ROOT_SANDBOX_ENV,
    ].flatMap((name) => ['-u', name]),
    `${BRIEF_ENV}=${quote(input.brief.id)}`,
    `${PARENT_SESSION_ENV}=${quote(input.parentExecutionId)}`,
    ...installEnvPairs,
    ...workerCommand.map(quote),
  ].join(' ')
}
