import { formatDay } from '@/features/finance/format-money'
import type { WebhookDelivery } from '@/features/platform/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusChip } from '@/design-system/data/status-dot'

export const WEBHOOK_DELIVERY_STATUS_LABELS: Record<
  WebhookDelivery['status'],
  string
> = {
  pending: 'Pending',
  succeeded: 'Succeeded',
  failed: 'Failed',
}

function statusTone(status: WebhookDelivery['status']) {
  if (status === 'failed') return 'negative' as const
  if (status === 'pending') return 'warning' as const
  return 'positive' as const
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
  const allSucceeded =
    deliveries.length >= 2 &&
    deliveries.every((delivery) => delivery.status === 'succeeded')
  const columns = [
    { key: 'event', header: 'Event type' },
    ...(!allSucceeded ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'response', header: 'Response' },
    { key: 'attempt', header: 'Attempt' },
    { key: 'next', header: 'Next attempt' },
  ]
  return (
    <div>
      {allSucceeded ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          All succeeded
        </p>
      ) : null}
      <ProjectsTable caption="Webhook deliveries" columns={columns}>
        {deliveries.length === 0 ? (
          <ProjectsTableEmpty
            colSpan={columns.length}
            title="No webhook deliveries yet"
          />
        ) : (
          deliveries.map((delivery) => (
            <tr key={delivery.id}>
              <td className="text-fg text-caption font-mono">
                {delivery.eventType}
              </td>
              {!allSucceeded ? (
                <td>
                  {delivery.status === 'succeeded' ? (
                    <span className="text-fg-muted text-small">
                      {WEBHOOK_DELIVERY_STATUS_LABELS[delivery.status]}
                    </span>
                  ) : (
                    <StatusChip tone={statusTone(delivery.status)}>
                      {WEBHOOK_DELIVERY_STATUS_LABELS[delivery.status]}
                    </StatusChip>
                  )}
                </td>
              ) : null}
              <td className="text-fg-muted text-small text-right tabular-nums">
                {delivery.responseCode === null ? (
                  <span>—</span>
                ) : (
                  <span>{delivery.responseCode}</span>
                )}
              </td>
              <td className="text-fg text-small text-right tabular-nums">
                {delivery.attempt}
              </td>
              <td className="text-fg-muted text-caption whitespace-nowrap">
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
    </div>
  )
}
