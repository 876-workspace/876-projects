import type { Event } from '@sentry/core'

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
  // Span attributes may include request URLs and headers.
  if (event.contexts?.trace) delete event.contexts.trace.data
  for (const span of event.spans ?? []) {
    span.data = {}
    delete span.description
  }
  return event
}
