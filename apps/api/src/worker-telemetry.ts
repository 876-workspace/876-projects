import * as Sentry from '@sentry/cloudflare'
import type { Event } from '@sentry/cloudflare'

// Projects IDs use a prefix and UUIDv7 hex. Also accept display keys, UUIDs,
// numeric IDs and external provider IDs.
const identifierSegment =
  /^(?:[a-z][a-z0-9]*_[a-z0-9_-]+|[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z][a-z0-9]*-\d+|\d+)$/i
// Redact encoded and long opaque values without masking kebab-case route names.
const opaqueSegment =
  /^(?:[a-z0-9]{24,}|(?=.*[0-9._~%+=])[a-z0-9._~%+=-]{24,}|[^/]*%[^/]*)$/i

export function routePattern(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) =>
      identifierSegment.test(segment) || opaqueSegment.test(segment)
        ? ':id'
        : segment
    )
    .join('/')
}

export function reportSlowRequest(
  request: Pick<Request, 'method' | 'url'>,
  status: number,
  durationMs: number
) {
  if (durationMs <= 10_000 || !Sentry.isEnabled()) return
  Sentry.captureMessage('Slow API request', {
    level: 'warning',
    tags: {
      method: request.method,
      route: routePattern(new URL(request.url).pathname),
      status: String(status),
    },
    contexts: { timing: { durationMs } },
  })
}

/** API telemetry must never include raw request metadata or payloads. */
export function scrubApiEvent<T extends Event>(event: T): T {
  delete event.request
  delete event.breadcrumbs
  delete event.user
  delete event.extra
  if (event.transaction)
    event.transaction = routePattern(event.transaction.split(/[?#]/, 1)[0])
  if (event.contexts?.trace) delete event.contexts.trace.data
  for (const span of event.spans ?? []) {
    span.data = {}
    delete span.description
  }
  return event
}
