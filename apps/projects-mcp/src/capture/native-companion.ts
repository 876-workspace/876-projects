import { readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Execution } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config'
import { runNativePresence } from './native-presence'
import { recordSessionPresenceFailure } from './session-presence'
import { createNativeTaskMirror } from '../task-sync/native'
import { museTodoSnapshots } from '../task-sync/muse'

const companions = new Map<string, AbortController>()

async function owningHost(harness: 'codex' | 'muse') {
  let pid = process.ppid
  for (let depth = 0; depth < 12 && pid > 1; depth++) {
    const fields = await readFile(`/proc/${pid}/stat`, 'utf8')
    const end = fields.lastIndexOf(')')
    const command = fields.slice(fields.indexOf('(') + 1, end)
    if (command === harness) return pid
    pid = Number(fields.slice(end + 2).split(' ')[1])
  }
  return null
}

/** Auto-attach only to a native session under this MCP server's own harness ancestry. */
export async function attachNativePresence(
  client: ProjectsOperatorClient,
  config: Config,
  execution: Execution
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
    const hostPid = await owningHost(harness)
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
      return `Native admission unavailable: ${observer.error.code}. Authorized work continues.`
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
    const lifetime = new AbortController()
    companions.set(execution.id, lifetime)
    const env = {
      ...process.env,
      PROJECTS_HARNESS_SESSION_ID: session.data.id,
      PROJECTS_EXECUTION_ID: execution.id,
      PROJECTS_RUN_ID: execution.runId,
      PROJECTS_PROJECT_ID: session.data.projectId ?? undefined,
      PROJECTS_EXTERNAL_SESSION_ID: nativeId,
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
        : undefined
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
      .finally(() => {
        mirror?.stop()
        lifetime.abort()
        if (companions.get(execution.id) === lifetime)
          companions.delete(execution.id)
      })
    return 'Native presence companion attached; verify observed presence with delivery_live_scopes_list.'
  } catch {
    return 'Native presence adapter unavailable for this session; use the process wrapper or native-session companion and check the live projection.'
  }
}
