import * as Sentry from '@sentry/nextjs'
import { suppressProjectsHydrationDiagnostics } from './lib/hydration-diagnostics.js'
import { scrubSentryEvent } from './lib/sentry-scrubber.js'

// App-wide user preference: hide hydration diagnostics without filtering other errors.
suppressProjectsHydrationDiagnostics()

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    sendDefaultPii: false,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: scrubSentryEvent,
    beforeSendTransaction: scrubSentryEvent,
  })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
