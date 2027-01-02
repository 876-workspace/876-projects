'use client'

import type { WebhookEndpoint } from '@/features/platform/types'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'

const endpointHref = ({ id }: WebhookEndpoint) =>
  `/settings/webhooks/${encodeURIComponent(id)}`

const eventsOf = ({ eventTypes }: WebhookEndpoint) =>
  eventTypes.length === 1 ? '1 event' : `${eventTypes.length} events`

const enabledOf = ({ enabled }: WebhookEndpoint) =>
  enabled ? 'Enabled' : 'Disabled'

const signedOf = ({ hasSecret }: WebhookEndpoint) =>
  hasSecret ? 'Signed' : 'Unsigned'

const Enabled = ({ endpoint }: { endpoint: WebhookEndpoint }) => (
  <Badge variant="dot" tone={endpoint.enabled ? 'positive' : 'neutral'}>
    {enabledOf(endpoint)}
  </Badge>
)

/** An endpoint this many failures in a row is failing. */
const FAILING = 5

const COLUMNS = completeColumns<WebhookEndpoint>([
  {
    id: 'url',
    label: 'Endpoint',
    value: (row) => row.url,
    cell: (row) => <RecordName name={row.url} href={endpointHref(row)} />,
  },
  {
    id: 'status',
    label: 'Status',
    value: enabledOf,
    cell: (row) => <Enabled endpoint={row} />,
  },
  {
    id: 'events',
    label: 'Events',
    value: (row) => row.eventTypes.length,
    cell: eventsOf,
  },
  { id: 'signed', label: 'Signed', value: signedOf, cell: signedOf },
  {
    id: 'failures',
    label: 'Consecutive failures',
    align: 'right',
    value: (row) => row.consecutiveFailures,
    cell: (row) => (
      <span
        className={
          row.consecutiveFailures >= FAILING
            ? 'text-bad font-semibold'
            : 'text-fg-muted'
        }
        data-slot={
          row.consecutiveFailures >= FAILING
            ? 'endpoint-failing'
            : 'endpoint-failures'
        }
      >
        {row.consecutiveFailures}
      </span>
    ),
  },
])

const PHONE_ROW = {
  label: (row: WebhookEndpoint) => `Open ${row.url}`,
  primary: (row: WebhookEndpoint) => row.url,
  secondary: (row: WebhookEndpoint) => [
    eventsOf(row),
    signedOf(row),
    row.consecutiveFailures > 0
      ? `${row.consecutiveFailures} consecutive failures`
      : null,
  ],
  meta: (row: WebhookEndpoint) => <Enabled endpoint={row} />,
}

const HEADER = {
  title: <PageTitle>Webhooks</PageTitle>,
  actions: [
    newAction('settings.webhooks', '/settings/webhooks/new', 'New endpoint'),
  ],
}

const COPY = {
  section: 'Webhook endpoints',
  noun: 'endpoints',
  empty: {
    title: 'No webhook endpoints yet',
    description: 'Signed https endpoints receive project events.',
  },
  noResults: { title: 'No endpoints match' },
  error: { title: 'Webhook endpoints could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search endpoints…',
  text: (row: WebhookEndpoint) => `${row.url} ${row.eventTypes.join(' ')}`,
}

/** The endpoints that receive project events. */
export function ProjectsWebhookEndpointList({
  endpoints,
  error,
}: {
  endpoints: readonly WebhookEndpoint[]
  error?: ListLoadError | null
}) {
  return (
    <CompleteList
      surface="page"
      resource="projects.webhooks"
      copy={COPY}
      rows={endpoints}
      columns={COLUMNS}
      phoneRow={PHONE_ROW}
      href={endpointHref}
      search={SEARCH}
      header={HEADER}
      error={error}
    />
  )
}
