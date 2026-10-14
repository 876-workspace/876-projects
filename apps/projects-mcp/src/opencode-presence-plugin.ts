import { validateConfig } from './config'
import { createProjectsOperatorClient } from './server'
import { createOpencodePresenceObserver } from './capture/opencode-presence'
import { startProcessPresence } from './capture/process-presence'

/** Opt-in native plugin; never wraps unrelated child processes as interactive presence. */
export async function ProjectsLivePresence() {
  if (process.env.PROJECTS_PRESENCE_OPENCODE !== '1') return {}
  const externalId = process.env.PROJECTS_EXTERNAL_SESSION_ID
  const sessionId = process.env.PROJECTS_HARNESS_SESSION_ID
  const executionId = process.env.PROJECTS_EXECUTION_ID
  if (!externalId || !sessionId || !executionId) return {}
  const config = validateConfig(process.env)
  const client = createProjectsOperatorClient(config)
  const lifetime = new AbortController()
  const observer = createOpencodePresenceObserver({
    sessionId: externalId,
    start(isActive) {
      let stopLease: (() => void) | undefined
      let stopped = false
      let starting = false
      const start = async () => {
        if (stopped || starting || stopLease || !isActive()) return
        starting = true
        try {
          const signal = AbortSignal.timeout(5000)
          const [session, execution] = await Promise.all([
            client.delivery.sessions.retrieve(
              config.organizationId,
              sessionId,
              { signal }
            ),
            client.delivery.executions.retrieve(
              config.organizationId,
              executionId,
              { signal }
            ),
          ])
          if (
            stopped ||
            !isActive() ||
            session.error ||
            execution.error ||
            session.data.externalSessionId !== externalId ||
            session.data.harnessKey !== 'opencode' ||
            execution.data.harnessSessionId !== sessionId
          )
            return
          stopLease = startProcessPresence(
            client,
            config,
            process.env,
            lifetime.signal,
            undefined,
            () => {
              stopLease?.()
              stopLease = undefined
            },
            isActive
          )
        } finally {
          starting = false
        }
      }
      const attempt = () =>
        void start().catch(() =>
          process.stderr.write(
            '[876 Projects presence] OpenCode adapter unavailable; repair tracking while work continues.\n'
          )
        )
      attempt()
      const retry = setInterval(attempt, 25000)
      retry.unref()
      return () => {
        stopped = true
        clearInterval(retry)
        stopLease?.()
      }
    },
  })
  const stop = () => {
    lifetime.abort()
    observer.stop()
  }
  process.once('exit', stop)
  return {
    async event({ event }: { event: unknown }) {
      if (
        typeof event === 'object' &&
        event !== null &&
        'type' in event &&
        event.type === 'server.instance.disposed'
      )
        stop()
      else observer.observe(event)
    },
  }
}
