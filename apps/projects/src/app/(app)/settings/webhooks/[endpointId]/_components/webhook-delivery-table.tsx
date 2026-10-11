import { formatDay } from '@876/projects-ui/finance/format-money'
import type { WebhookDelivery } from '@876/projects-ui/platform/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusDot } from '@/design-system/data/status-dot'

export const WEBHOOK_DELIVERY_STATUS_LABELS: Record<
  WebhookDelivery['status'],
  string
> = {
  pending: 'Pending',
  succeeded: 'Succeeded',
  failed: 'Failed',
}

function statusTone(status: WebhookDelivery['status']) {
  if (status === 'succeeded') return 'positive' as const
  if (status === 'failed') return 'negative' as const
  return 'neutral' as const
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDay(timestamp)} ${hours}:${minutes} UTC`
}

/** Projects-owned webhook delivery history table. */
export function ProjectsWebhookDeliveryTable({
  deliveries,
}: {
  deliveries: readonly WebhookDelivery[]
}) {
  return (
    <ProjectsTable
      caption="Webhook deliveries"
      columns={[
        { key: 'event', header: 'Event type' },
        { key: 'status', header: 'Status' },
        { key: 'response', header: 'Response' },
        { key: 'attempt', header: 'Attempt' },
        { key: 'next', header: 'Next attempt' },
      ]}
    >
      {deliveries.length === 0 ? (
        <ProjectsTableEmpty colSpan={5} title="No webhook deliveries yet" />
      ) : (
        deliveries.map((delivery) => (
          <tr key={delivery.id}>
            <td className="text-fg font-mono text-[11.5px]">
              {delivery.eventType}
            </td>
            <td>
              <StatusDot tone={statusTone(delivery.status)}>
                {WEBHOOK_DELIVERY_STATUS_LABELS[delivery.status]}
              </StatusDot>
            </td>
            <td className="text-fg-muted text-right text-[12.5px] tabular-nums">
              {delivery.responseCode === null ? (
                <span>—</span>
              ) : (
                <span>{delivery.responseCode}</span>
              )}
            </td>
            <td className="text-fg text-right text-[12.5px] tabular-nums">
              {delivery.attempt}
            </td>
            <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
              {delivery.nextAttemptAt === null ? (
                <span>—</span>
              ) : (
                formatTime(delivery.nextAttemptAt)
              )}
            </td>
          </tr>
        ))
      )}
    </ProjectsTable>
  )
}
