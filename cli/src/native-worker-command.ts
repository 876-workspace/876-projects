import { BRIEF_ENV, PARENT_SESSION_ENV } from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  buildWorkerPreamble,
  type WorkerPreambleParams,
} from './daemon/delegations.js'
import {
  CHILD_SCOPED_VARS,
  STRIPPED_ORCHESTRATOR_VARS,
} from './daemon/child-env.js'
import { listProfiles } from './daemon/profiles.js'
import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import {
  buildDelegatedHarnessCommand,
  headlessAccessFor,
} from './harnesses/command.js'

export type NativeWorkerTarget = {
  profile?: string
  harness?: string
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
}

const quote = (word: string) =>
  /^[A-Za-z0-9_@%+=:,./-]+$/.test(word)
    ? word
    : `'${word.replaceAll("'", `'\\''`)}'`

const isLaunchHarness = (id: string): id is HarnessId =>
  Object.hasOwn(HARNESS_LAUNCH_PROFILES, id)

/**
 * A headless, runnable command for the worker the daemon would have launched:
 * the target's harness (else the server-routed one, else the first local
 * profile's) with the worker preamble as its prompt. Returns null when no
 * harness can be determined.
 */
export async function buildNativeWorkerCommand(
  input: NativeWorkerCommandInput
): Promise<string | null> {
  const profiles: Awaited<ReturnType<typeof listProfiles>> = await listProfiles(
    input.env
  ).catch(() => ({}))
  const named = input.target?.profile
    ? profiles[input.target.profile]
    : undefined
  const first = Object.values(profiles)[0]
  const spec =
    named ??
    (input.target?.harness
      ? {
          harness: input.target.harness,
          model: input.target.model,
          effort: input.target.effort,
        }
      : input.routed?.harness
        ? { harness: input.routed.harness, model: input.routed.model }
        : first)
  if (!spec || !isLaunchHarness(spec.harness)) return null

  const command = buildDelegatedHarnessCommand(
    {
      taskId: input.taskId,
      briefId: input.brief.id,
      harness: spec.harness,
      model: spec.model,
      effort: input.target?.effort ?? ('effort' in spec ? spec.effort : undefined),
      access: headlessAccessFor(
        spec.harness,
        'access' in spec ? spec.access : undefined
      ),
    },
    buildWorkerPreamble({
      brief: input.brief,
      cwd: input.cwd,
      continuationNote: input.continuationNote,
    })
  )
  return [
    'env',
    ...[...CHILD_SCOPED_VARS, ...STRIPPED_ORCHESTRATOR_VARS].flatMap((name) => [
      '-u',
      name,
    ]),
    `${BRIEF_ENV}=${quote(input.brief.id)}`,
    `${PARENT_SESSION_ENV}=${quote(input.parentExecutionId)}`,
    ...command.map(quote),
  ].join(' ')
}
