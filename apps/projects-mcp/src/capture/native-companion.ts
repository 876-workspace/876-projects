import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Execution } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config'
import { runNativePresence } from './native-presence'
import { findOwningHostPid } from './host-ancestry'
import { recordSessionPresenceFailure } from './session-presence'
import { createNativeTaskMirror } from '../task-sync/native'
import { museTodoSnapshots } from '../task-sync/muse'

const companions = new Map<string, AbortController>()

/** Auto-attach only to a native session under this MCP server's own harness ancestry. */
export async function attachNativePresence(
  client: ProjectsOperatorClient,
  config: Config,
  execution: Execution,
  options: { waitForObservation?: boolean } = {}
): Promise<string | null> {
  const existing = companions.get(execution.id)
  if (execution.status !== 'running') {
    existing?.abort()
    companions.delete(execution.id)
    return null
  }
  if (existing) return null
  const harness = ['codex', 'codex-cli'].includes(execution.harnessKey ?? '')
    ? 'codex'
    : ['muse', 'muse-code'].includes(execution.harnessKey ?? '')
      ? 'muse'
      : null
  if (!harness || !execution.harnessSessionId)
    return 'No native presence adapter attached; use the process wrapper and check the live projection.'
  try {
    const session = await client.delivery.sessions.retrieve(
      config.organizationId,
      execution.harnessSessionId,
      { signal: AbortSignal.timeout(5000) }
    )
    if (session.error)
      return 'Native presence session lookup failed; check harness_sessions_get.'
    const nativeId = session.data.externalSessionId
    if (!nativeId || !/^[a-f0-9-]{36}$/.test(nativeId))
      return 'Native presence needs the real harness externalSessionId; session registration alone is not live.'
    const hostPid = await findOwningHostPid(harness)
    if (!hostPid)
      return 'MCP is outside the native harness process ancestry; use the native-session companion or process wrapper.'
    const observer = await client.runtime.registerObserver(
      config.organizationId,
      {
        projectId: session.data.projectId,
        externalSessionId: nativeId,
        harnessKey: execution.harnessKey ?? harness,
        harnessVersion: execution.harnessVersion,
        adapterInstanceId: execution.id,
        executionId: execution.id,
        harnessSessionId: session.data.id,
      },
      { signal: AbortSignal.timeout(5000) }
    )
    if (observer.error)
      return `Native admission unavailable: ${observer.error.code}. Establish live presence, verify the lease, and repair before continuing work.`
    const date = new Date(session.data.startedAt * 1000)
      .toISOString()
      .slice(0, 10)
      .split('-')
    const directory = join(
      homedir(),
      harness === 'codex' ? '.codex/sessions' : '.local/share/muse/sessions',
      ...date
    )
    const path =
      harness === 'muse'
        ? join(directory, nativeId, 'session.jsonl')
        : join(
            directory,
            (await readdir(directory)).find((name) =>
              name.endsWith(`-${nativeId}.jsonl`)
            ) ?? 'missing'
          )
    await stat(path)
    const credential = await client.runtime.mintObserverCredential(
      config.organizationId,
      observer.data.id,
      { signal: AbortSignal.timeout(5000) }
    )
    if (credential.error)
      return `Native observer credential unavailable: ${credential.error.code}. Repair the actual runtime binding.`
    const lifetime = new AbortController()
    companions.set(execution.id, lifetime)
    const env = {
      ...process.env,
      PROJECTS_HARNESS_SESSION_ID: session.data.id,
      PROJECTS_EXECUTION_ID: execution.id,
      PROJECTS_RUN_ID: execution.runId,
      PROJECTS_PROJECT_ID: session.data.projectId ?? undefined,
      PROJECTS_EXTERNAL_SESSION_ID: nativeId,
      PROJECTS_OBSERVER_CREDENTIAL: credential.data.token,
    }
    const mirror =
      harness === 'muse'
        ? createNativeTaskMirror({
            harnessKey: session.data.harnessKey ?? 'muse-code',
            sessionId: session.data.id,
            listId: `native-todos:${execution.runId}`,
            warn: () =>
              console.error(
                '[876 Projects tasks] native mirror degraded; authorized work continues.'
              ),
            async send(snapshot) {
              const result = await client.delivery.tasks.ingestNativeChecklist(
                config.organizationId,
                execution.runId,
                snapshot,
                { signal: AbortSignal.timeout(5000) }
              )
              return result.error === null
            },
          })
        : null
    let observed: (() => void) | undefined
    let observationTimer: ReturnType<typeof setTimeout> | undefined
    const observation = options.waitForObservation
      ? new Promise<void>((resolve) => {
          observed = resolve
          observationTimer = setTimeout(resolve, 5000)
        })
      : null
    void runNativePresence(
      client,
      config,
      env,
      path,
      harness,
      hostPid,
      lifetime.signal,
      (message) => console.error(message),
      mirror
        ? (value) => {
            for (const snapshot of museTodoSnapshots(
              value,
              nativeId,
              execution.startedAt ?? execution.createdAt
            ))
              mirror.observe(snapshot.tasks, snapshot.revision)
          }
        : undefined,
      observed
    )
      .catch(async () => {
        console.error(
          '[876 Projects presence] native observation failed; inspect the live projection.'
        )
        try {
          const recorded = await recordSessionPresenceFailure(
            client.delivery.sessions,
            config.organizationId,
            session.data.id,
            'native-observation',
            AbortSignal.timeout(5000)
          )
          if (!recorded)
            console.error('[876 Projects presence] diagnostic unavailable.')
        } catch {
          console.error('[876 Projects presence] diagnostic unavailable.')
        }
      })
      .finally(async () => {
        mirror?.stop()
        lifetime.abort()
        if (companions.get(execution.id) === lifetime)
          companions.delete(execution.id)
        try {
          const revoked = await client.runtime.revokeObserverCredential(
            config.organizationId,
            credential.data.id,
            { signal: AbortSignal.timeout(5000) }
          )
          if (revoked.error)
            console.error(
              '[876 Projects presence] observer credential revocation unavailable.'
            )
        } catch {
          console.error(
            '[876 Projects presence] observer credential revocation unavailable.'
          )
        }
      })
    if (observation) await observation
    if (observationTimer) clearTimeout(observationTimer)
    return 'Native presence companion attached.'
  } catch {
    return 'Native presence adapter unavailable for this session; use the process wrapper or native-session companion and check the live projection.'
  }
}
