import type { Event } from '@sentry/core'

import { scrubbedRoutePattern } from '@/components/ui/analytics/route-scrub'

/** Remove request payloads and credentials before sending telemetry. */
export function scrubSentryEvent<T extends Event>(event: T): T {
  if (event.request) {
    const { method, url } = event.request
    event.request = { method, url: url?.split(/[?#]/, 1)[0] }
  }
  // Breadcrumbs can contain URLs, console arguments and fetch metadata.
  delete event.breadcrumbs
  delete event.user
  delete event.extra
  if (event.transaction)
    event.transaction = event.transaction.split(/[?#]/, 1)[0]
  // A not-found page's address still names the record that was asked for, so
  // its route pattern is sent instead.
  const pattern = scrubbedRoutePattern()
  if (pattern) {
    if (event.request?.url) event.request.url = pattern
    if (event.transaction) event.transaction = pattern
  }
  // Span attributes may include request URLs and headers.
  if (event.contexts?.trace) delete event.contexts.trace.data
  for (const span of event.spans ?? []) {
    span.data = {}
    delete span.description
  }
  return event
}
