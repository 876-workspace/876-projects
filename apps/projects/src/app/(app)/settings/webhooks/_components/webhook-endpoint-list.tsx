import type { WebhookEndpoint } from '@876/projects-ui/platform/types'

import { StatusDot } from '@/design-system/data/status-dot'

/** Projects-owned webhook endpoint list. */
export function ProjectsWebhookEndpointList({
  endpoints,
}: {
  endpoints: readonly WebhookEndpoint[]
}) {
  if (endpoints.length === 0) {
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No webhook endpoints yet
      </p>
    )
  }

  return (
    <ul data-slot="webhook-endpoint-list" className="flex flex-col">
      {endpoints.map((endpoint) => (
        <li key={endpoint.id} className="border-line border-b py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-fg min-w-0 flex-1 font-mono text-[11.5px] break-all">
              {endpoint.url}
            </span>
            <StatusDot tone={endpoint.enabled ? 'positive' : 'neutral'}>
              {endpoint.enabled ? 'Enabled' : 'Disabled'}
            </StatusDot>
          </div>
          <p className="text-fg-muted mt-2 text-[11.5px]">
            {endpoint.eventTypes.length === 1
              ? '1 event'
              : `${endpoint.eventTypes.length} events`}
            {endpoint.hasSecret ? ' · Signed' : ' · Unsigned'}
          </p>
          <p className="mt-1 text-[11.5px]">
            <span className="text-fg-muted">Consecutive failures </span>
            <span
              className={
                endpoint.consecutiveFailures >= 5
                  ? 'text-bad font-semibold tabular-nums'
                  : 'text-fg-muted tabular-nums'
              }
              data-slot={
                endpoint.consecutiveFailures >= 5
                  ? 'endpoint-failing'
                  : 'endpoint-failures'
              }
            >
              {endpoint.consecutiveFailures}
            </span>
          </p>
        </li>
      ))}
    </ul>
  )
}
