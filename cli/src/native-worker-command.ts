import { BRIEF_ENV, PARENT_SESSION_ENV } from '@876/projects/agent-lineage'

import {
  buildWorkerPreamble,
  type WorkerPreambleParams,
} from './daemon/delegations.js'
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
import { headlessProfileEnv } from './daemon/root-sandbox.js'
import type { HostEnvironment } from './env.js'
import { launchHarnessId } from './harness.js'
import {
  buildDelegatedHarnessCommand,
  headlessAccessFor,
  headlessAccessWarning,
} from './harnesses/command.js'

export type NativeWorkerTarget = {
  profile?: string
  harness?: string
  account?: string
  model?: string
  effort?: string
}

export type NativeWorkerCommandInput = {
  env: HostEnvironment
  brief: WorkerPreambleParams['brief']
  cwd: string
  continuationNote?: string | null
  parentExecutionId: string
  taskId: string
  /** What the caller asked for. */
  target?: NativeWorkerTarget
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
  if (input.target?.profile)
    input.onWarning?.(
      '--profile is no longer used; pass --model, --effort and --account.'
    )
  const requested = input.target?.harness
    ? input.target
    : { ...input.routed, ...input.target }
  const harness = requested?.harness && launchHarnessId(requested.harness)
  let profile: LaunchRoute
  try {
    const resolved = resolveLaunchTarget({
      target: { ...requested, ...(harness ? { harness } : {}) },
      accounts: await readAccountsConfig(input.env.homeDir),
    })
    for (const warning of resolved.warnings) input.onWarning?.(warning)
    profile = resolved.route
  } catch (error) {
    if (error instanceof LaunchTargetError) return null
    throw error
  }
  if (!launchHarnessId(profile.harness) || profile.runtime === 't3') return null

  const command = buildDelegatedHarnessCommand(
    {
      taskId: input.taskId,
      briefId: input.brief.id,
      harness: profile.harness,
      model: profile.rawModelIdentifier,
      effort:
        profile.rawModelIdentifier === profile.model
          ? profile.effort
          : undefined,
      access: headlessAccessFor(profile.harness),
    },
    buildWorkerPreamble({
      brief: input.brief,
      cwd: input.cwd,
      continuationNote: input.continuationNote,
    })
  )
  const accessWarning = headlessAccessWarning(profile.harness)
  if (accessWarning) input.onWarning?.(accessWarning)
  const profileEnv = headlessProfileEnv(profile)
  // The fallback prints a shell command. Only expose installation paths and
  // the root sandbox setting, since other profile variables can hold secrets.
  const installKeys = new Set([
    'HOME',
    'PATH',
    'IS_SANDBOX',
    ACCOUNT_CONFIG_VARIABLES[profile.harness],
  ])
  const installEnv = Object.entries(profileEnv)
    .filter(([name]) => installKeys.has(name))
    .map(([name, value]) => `${name}=${quote(value)}`)
  return [
    'env',
    ...[...CHILD_SCOPED_VARS, ...STRIPPED_ORCHESTRATOR_VARS].flatMap((name) => [
      '-u',
      name,
    ]),
    `${BRIEF_ENV}=${quote(input.brief.id)}`,
    `${PARENT_SESSION_ENV}=${quote(input.parentExecutionId)}`,
    ...installEnv,
    ...command.map(quote),
  ].join(' ')
}
