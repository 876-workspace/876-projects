import { httpServerHandler } from 'cloudflare:node'
import type { ExportedHandler } from '@cloudflare/workers-types'
import * as Sentry from '@sentry/cloudflare'
import { wrapRequestHandler } from '@sentry/cloudflare/request'
import { reportSlowRequest, scrubApiEvent } from './worker-telemetry.js'

type Handler = ReturnType<typeof httpServerHandler>
type Env = { PROJECTS_DB?: { connectionString: string }; SENTRY_DSN?: string }

let handler: Handler | undefined

/**
 * Cloudflare Workers entrypoint. The Express application is built on the
 * first request rather than at import, so its setup does not count against
 * the Worker startup CPU limit. It listens on a virtual port that Workers
 * routes incoming requests to.
 */
async function load(env: Env): Promise<Handler> {
  if (handler) return handler
  routeThroughHyperdrive(env)
  const { default: app } = await import('./index.js')
  app.listen(8080)
  handler = httpServerHandler({ port: 8080 })
  return handler
}

/**
 * Routes database connections through the Hyperdrive binding when it is
 * present. Hyperdrive drops the URL's query, so the schema parameter from the
 * configured URL is carried over.
 */
function routeThroughHyperdrive(env: Env) {
  const hyperdrive = env.PROJECTS_DB?.connectionString
  if (!hyperdrive) return
  const url = new URL(hyperdrive)
  const configured = process.env.PROJECTS_DATABASE_URL
  const schema = configured && new URL(configured).searchParams.get('schema')
  if (schema) url.searchParams.set('schema', schema)
  process.env.PROJECTS_DATABASE_URL = url.toString()
}

/** The cron triggers in wrangler.jsonc, which must list the same strings. */
const HOURLY_CRON = '0 * * * *'
const MINUTE_CRON = '* * * * *'

/**
 * The hourly catalog sync. It runs the same work as
 * GET /internal/ai-catalog/sync, under the same advisory lock, without
 * starting the Express application.
 */
async function syncAiCatalog(env: Env) {
  routeThroughHyperdrive(env)
  const { runAiCatalogSync } =
    await import('./modules/ai-catalog/ai-catalog.sync-job.js')
  const outcome = await runAiCatalogSync()
  if (
    outcome.acquired &&
    outcome.value.runs.every((run) => run.status === 'failed')
  )
    throw new Error('AI catalog sync failed for every source')
}

/** The hourly close of handoffs whose key expired more than a day ago. */
async function closeExpiredHandoffs(env: Env) {
  routeThroughHyperdrive(env)
  const expiry = await import('./modules/work-handoffs/work-handoffs.expiry.js')
  await expiry.closeExpiredHandoffs()
}

async function closeFinishedRuns(env: Env) {
  routeThroughHyperdrive(env)
  const { sweepFinishedRuns } =
    await import('./modules/delivery/delivery.run-auto-close.js')
  await sweepFinishedRuns()
}

/** The one-minute end of orphaned and stale agent sessions. */
async function reconcileAgentSessions(env: Env) {
  routeThroughHyperdrive(env)
  const { reconcileOpenTenants } =
    await import('./modules/agent-sessions/agent-session.service.js')
  await reconcileOpenTenants()
}

/**
 * The one-minute move of reminders whose due date changed, and the retry of
 * moves Work refused. The same drain runs with `/internal/automation/drain`.
 */
async function moveReminders(env: Env) {
  routeThroughHyperdrive(env)
  await import('./configuration/startup.js')
  const { initializeProviders } = await import('./providers/index.js')
  await initializeProviders()
  const { drainReminderOffsets } =
    await import('./modules/calendar/calendar.service.js')
  await drainReminderOffsets(25)
}

const worker = {
  async scheduled(controller, env, context) {
    // Each has its own promise, so that a failure of one never stops the other.
    switch (controller.cron) {
      case HOURLY_CRON:
        context.waitUntil(syncAiCatalog(env))
        context.waitUntil(closeExpiredHandoffs(env))
        context.waitUntil(closeFinishedRuns(env))
        return
      case MINUTE_CRON:
        context.waitUntil(reconcileAgentSessions(env))
        context.waitUntil(moveReminders(env))
        return
      default:
        throw new Error(`No scheduled job for the cron "${controller.cron}"`)
    }
  },
  async fetch(request, env, context) {
    const started = Date.now()
    let status = 500
    try {
      const loaded = await load(env)
      // Cloudflare compresses responses at the edge. Letting Express compress
      // too would encode the body twice.
      const headers = new Headers([...request.headers])
      headers.delete('accept-encoding')
      const response = await loaded.fetch!(
        // The Worker Request constructor preserves incoming cf metadata when
        // cloning. The DOM constructor type cannot express that overload.
        new Request(request as unknown as Request, {
          headers,
        }) as unknown as typeof request,
        env,
        context
      )
      status = response.status
      return response
    } finally {
      if (env.SENTRY_DSN)
        reportSlowRequest(request, status, Date.now() - started)
    }
  },
} satisfies ExportedHandler<Env>

const sentryOptions = (env: Env): Sentry.CloudflareOptions => ({
  dsn: env.SENTRY_DSN,
  sendDefaultPii: false,
  integrations: [Sentry.httpServerIntegration({ maxRequestBodySize: 'none' })],
  tracesSampleRate: 0.1,
  beforeSend: scrubApiEvent,
  beforeSendTransaction: scrubApiEvent,
})

const instrumented = Sentry.withSentry(sentryOptions, { ...worker })

// The SDK assumes ambient Workers Response types. Adapt its signature here
// so the rest of the Express package can keep using Node/DOM types.
const wrapWorkerRequest = wrapRequestHandler as unknown as (
  options: Parameters<typeof wrapRequestHandler>[0],
  handle: () => ReturnType<typeof worker.fetch>
) => ReturnType<typeof worker.fetch>

export default {
  scheduled(controller, env, context) {
    if (!env.SENTRY_DSN) return worker.scheduled(controller, env, context)
    return instrumented.scheduled!(controller, env, context)
  },
  fetch(request, env, context) {
    if (!env.SENTRY_DSN) return worker.fetch(request, env, context)
    // withSentry skips HEAD and OPTIONS by default. These requests still need
    // error and slow-request reporting.
    if (request.method === 'HEAD' || request.method === 'OPTIONS') {
      return wrapWorkerRequest(
        { options: sentryOptions(env), request, context },
        () => worker.fetch(request, env, context)
      )
    }
    return instrumented.fetch(request, env, context)
  },
} satisfies ExportedHandler<Env>
