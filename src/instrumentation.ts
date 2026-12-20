import { captureException, isEnabled } from '@sentry/core'
import type { Instrumentation } from 'next'

// The Worker entrypoint sets up Sentry for the lifetime of each request.
export const onRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context
) => {
  if (!isEnabled()) return
  captureException(error, {
    tags: {
      route: context.routePath,
      routeType: context.routeType,
      method: request.method,
      digest:
        error instanceof Error && 'digest' in error
          ? String(error.digest)
          : undefined,
    },
  })
}
