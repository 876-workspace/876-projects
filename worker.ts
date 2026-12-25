import type { ExecutionContext, Request } from '@cloudflare/workers-types'
import * as Sentry from '@sentry/cloudflare'
import { wrapRequestHandler } from '@sentry/cloudflare/request'
// OpenNext generates this entrypoint during the Worker build.
// @ts-ignore -- generated file is absent in a source checkout.
import handler from './.open-next/worker.js'
import { withWorkerTiming } from './src/lib/performance/worker-timing.js'
import { scrubSentryEvent } from './src/lib/sentry-scrubber.js'

// @ts-ignore -- preserve generated Durable Object exports.
export * from './.open-next/worker.js'

type Env = { SENTRY_DSN?: string }

const sentryOptions = (env: Env): Sentry.CloudflareOptions => ({
  dsn: env.SENTRY_DSN,
  sendDefaultPii: false,
  integrations: [Sentry.httpServerIntegration({ maxRequestBodySize: 'none' })],
  tracesSampleRate: 0.1,
  beforeSend: scrubSentryEvent,
  beforeSendTransaction: scrubSentryEvent,
})

const instrumented = Sentry.withSentry(sentryOptions, { ...handler })

function dispatch(request: Request, env: Env, context: ExecutionContext) {
  if (!env.SENTRY_DSN) return handler.fetch(request, env, context)
  if (request.method === 'HEAD' || request.method === 'OPTIONS') {
    return wrapRequestHandler(
      { options: sentryOptions(env), request, context },
      () => handler.fetch(request, env, context)
    )
  }
  return instrumented.fetch(request, env, context)
}

export default {
  ...handler,
  fetch(request: Request, env: Env, context: ExecutionContext) {
    return withWorkerTiming(() => dispatch(request, env, context))
  },
}
