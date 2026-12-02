import { formatDay } from '@/features/finance/format-money'
import type { WebhookDelivery } from '@/features/platform/types'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'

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
  const colCount = allSucceeded ? 4 : 5
  return (
    <div>
      {allSucceeded ? (
        <p className="text-fg-muted text-caption border-divider px-card border-b py-2">
          All succeeded
        </p>
      ) : null}
      <Table>
        <TableCaption className="sr-only">Webhook deliveries</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Event type</TableHead>
            {!allSucceeded ? <TableHead>Status</TableHead> : null}
            <TableHead>Response</TableHead>
            <TableHead>Attempt</TableHead>
            <TableHead>Next attempt</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={colCount}
                className="text-fg-muted py-12 text-center"
              >
                No webhook deliveries yet
              </TableCell>
            </TableRow>
          ) : (
            deliveries.map((delivery) => (
              <TableRow key={delivery.id}>
                <TableCell className="text-fg text-caption font-mono">
                  {delivery.eventType}
                </TableCell>
                {!allSucceeded ? (
                  <TableCell>
                    {delivery.status === 'succeeded' ? (
                      <span className="text-fg-muted text-small">
                        {WEBHOOK_DELIVERY_STATUS_LABELS[delivery.status]}
                      </span>
                    ) : (
                      <Badge tone={statusTone(delivery.status)}>
                        {WEBHOOK_DELIVERY_STATUS_LABELS[delivery.status]}
                      </Badge>
                    )}
                  </TableCell>
                ) : null}
                <TableCell className="text-fg-muted text-small text-right tabular-nums">
                  {delivery.responseCode === null ? (
                    <span>—</span>
                  ) : (
                    <span>{delivery.responseCode}</span>
                  )}
                </TableCell>
                <TableCell className="text-fg text-small text-right tabular-nums">
                  {delivery.attempt}
                </TableCell>
                <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                  {delivery.nextAttemptAt === null ? (
                    <span>—</span>
                  ) : (
                    formatTime(delivery.nextAttemptAt)
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
