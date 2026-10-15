import { validateConfig } from './config'
import { createProjectsOperatorClient } from './server'
import { createOpencodeTaskAdapter } from './task-sync/opencode'

/** Opt-in OpenCode plugin. Install the built entry in the native plugin directory. */
export async function ProjectsTaskSync() {
  if (process.env.PROJECTS_TASK_SYNC_OPENCODE !== '1') return {}
  const warn = () =>
    process.stderr.write(
      '[876 Projects tasks] sync unavailable; agent continues.\n'
    )
  try {
    const config = validateConfig(process.env)
    const externalSessionId = process.env.PROJECTS_EXTERNAL_SESSION_ID
    const sessionId = process.env.PROJECTS_HARNESS_SESSION_ID
    const executionId = process.env.PROJECTS_EXECUTION_ID
    const runId = process.env.PROJECTS_RUN_ID
    if (!externalSessionId || !sessionId || !executionId || !runId) {
      warn()
      return {}
    }
    const client = createProjectsOperatorClient(config)
    const adapter = createOpencodeTaskAdapter({
      externalSessionId,
      sessionId,
      listId: `native-todos:${runId}`,
      warn,
      async send(snapshot) {
        const signal = AbortSignal.timeout(5000)
        const [session, execution] = await Promise.all([
          client.delivery.sessions.retrieve(config.organizationId, sessionId, {
            signal,
          }),
          client.delivery.executions.retrieve(
            config.organizationId,
            executionId,
            { signal }
          ),
        ])
        if (
          session.error ||
          execution.error ||
          session.data.status !== 'active' ||
          session.data.externalSessionId !== externalSessionId ||
          session.data.harnessKey !== 'opencode' ||
          execution.data.harnessSessionId !== sessionId ||
          execution.data.runId !== runId ||
          execution.data.status !== 'running'
        )
          return false
        const result = await client.delivery.tasks.ingestNativeChecklist(
          config.organizationId,
          runId,
          snapshot,
          { signal }
        )
        return result.error === null
      },
    })
    return {
      event({ event }: { event: unknown }) {
        // Never await transport from a native hook or inspect message/tool payloads.
        adapter.observe(event)
      },
    }
  } catch {
    warn()
    return {}
  }
}
