import { randomUUID } from 'node:crypto'

import { formatNativeRef, parseNativeRef } from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import type { HarnessId } from '../../harness.js'
import {
  prepareObserverRegistration,
  type LaunchProjectsClient,
} from '../../projects.js'
import { claudeTelemetry, type ClaudeTelemetry } from './claude-telemetry.js'

/**
 * What every launch gives a worker's native session, whether the daemon or a
 * launch recipe builds it: its id and, for Claude, its request telemetry.
 */

/** A new session id, for a tool that takes one from its launcher. */
export function launchSessionId(harness: HarnessId): string | undefined {
  const { tap } = HARNESS_LAUNCH_PROFILES[harness]
  return tap.mode === 'stream' && tap.sessionIdFlag ? randomUUID() : undefined
}

/** The native reference of a session with this id, when it is one. */
export function launchNativeRef(
  harness: HarnessId,
  nativeSessionId: string | undefined
): string | null {
  if (!nativeSessionId) return null
  const ref = formatNativeRef({
    harness: harness === 'claude' ? 'claude-code' : harness,
    nativeSessionId,
  })
  return parseNativeRef(ref) ? ref : null
}

/**
 * Request telemetry of a launched Claude session, with the observer that its
 * events belong to. Null for another tool, or when it stays off. The caller
 * adds the variables to the worker's environment and revokes the credential
 * when the launch ends or does not start.
 */
export async function launchTelemetry(input: {
  executionId: string
  harness: HarnessId
  harnessVersion: string | null
  nativeSessionId: string | undefined
  projectId: string | null
  /** The environment that the worker gets. */
  env: Record<string, string>
  launch: Parameters<typeof claudeTelemetry>[0]['launch']
  trackingEnabled: (projectId: string) => Promise<boolean>
  registerObserver: (
    registration: Parameters<LaunchProjectsClient['registerObserver']>[0]
  ) => Promise<{ id: string } | { refused: string } | null>
  log: (message: string) => void
}): Promise<ClaudeTelemetry | null> {
  const { executionId, harness, nativeSessionId, projectId } = input
  if (harness !== 'claude') return null
  if (!projectId || !nativeSessionId) {
    const reason = !projectId ? 'no project' : 'no stream session id'
    input.log(`request telemetry is off: ${reason}`)
    return null
  }
  return claudeTelemetry({
    env: input.env,
    launch: input.launch,
    trackingEnabled: () => input.trackingEnabled(projectId),
    registerObserver: async () => {
      const prepared = prepareObserverRegistration({
        executionId,
        adapterInstanceId: executionId,
        externalSessionId: nativeSessionId,
        harnessKey: harness,
        harnessVersion: input.harnessVersion,
        projectId,
      })
      return prepared.error !== null
        ? { refused: prepared.error }
        : input.registerObserver(prepared.data)
    },
    log: input.log,
  })
}
