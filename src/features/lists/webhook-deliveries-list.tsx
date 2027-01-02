'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { WebhookDeliveryListRow } from '@876/projects/contracts'

import { formatDay } from '@/features/finance/format-money'
import { Callout } from '@/design-system/data/callout'
import { Badge } from '@/design-system/primitives/badge'
import { webhookEndpointsClient } from '@/lib/client'
import type { ServedRows } from '@/lib/views/view-list-request'

import { choiceLabel, NONE } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import { UnlessViewSays } from './unless-view-says'

const formatTime = (timestamp: number) =>
  `${formatDay(timestamp)} ${new Date(timestamp * 1000)
    .toISOString()
    .slice(11, 16)} UTC`

/** A delivery waiting for a retry is still pending to the person reading. */
const statusOf = ({ status }: WebhookDeliveryListRow) =>
  status === 'delivered' || status === 'succeeded'
    ? 'succeeded'
    : status === 'failed'
      ? 'failed'
      : 'pending'

const Status = ({ delivery }: { delivery: WebhookDeliveryListRow }) => {
  const status = statusOf(delivery)
  const label = choiceLabel('projects.webhook-deliveries', 'status', status)
  return status === 'succeeded' ? (
    <span className="text-fg-muted">{label}</span>
  ) : (
    <Badge tone={status === 'failed' ? 'negative' : 'warning'}>{label}</Badge>
  )
}

function deliveryDefinition(
  replay: (id: string) => void,
  pendingId: string | null
): ListDefinition<WebhookDeliveryListRow> {
  return {
    copy: {
      section: 'Deliveries',
      noun: 'deliveries',
      empty: { title: 'No webhook deliveries yet' },
      noResults: { title: 'No deliveries match' },
      error: { title: 'Deliveries could not be loaded' },
    },
    searchPlaceholder: 'Search deliveries…',
    columns: () => ({
      event: {
        cell: (row) => <span className="font-mono">{row.eventType}</span>,
      },
      status: { cell: (row) => <Status delivery={row} /> },
      response: { cell: (row) => row.responseCode ?? NONE },
      attempt: { cell: (row) => row.attempt },
      nextAttempt: {
        cell: (row) =>
          row.nextAttemptAt === null ? NONE : formatTime(row.nextAttemptAt),
      },
      created: { cell: (row) => formatTime(row.createdAt) },
    }),
    phoneRow: () => ({
      primary: (row) => row.eventType,
      secondary: (row) => [
        formatTime(row.createdAt),
        `Attempt ${row.attempt}`,
        row.responseCode === null ? null : `Response ${row.responseCode}`,
      ],
      meta: (row) => (
        <UnlessViewSays status={statusOf(row)}>
          <Status delivery={row} />
        </UnlessViewSays>
      ),
    }),
    rowActions: (row) =>
      statusOf(row) === 'failed'
        ? [
            {
              label: 'Replay',
              disabled: pendingId === row.id,
              onSelect: () => replay(row.id),
            },
          ]
        : [],
  }
}

/** What one endpoint was sent, on the Deliveries views. */
export function WebhookDeliveriesList({
  served,
}: {
  served: ServedRows<ListPage<WebhookDeliveryListRow>>
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<{ error?: string } | null>(null)
  const definition = useMemo(() => {
    async function replay(id: string) {
      setPendingId(id)
      setOutcome(null)
      const result = await webhookEndpointsClient.replay(id)
      setPendingId(null)
      if (result.error || !result.data) {
        setOutcome({
          error: result.error?.message ?? 'The delivery could not be replayed.',
        })
        return
      }
      setOutcome({})
      router.refresh()
    }
    return deliveryDefinition((id) => void replay(id), pendingId)
  }, [pendingId, router])

  return (
    <ListSection definition={definition} served={served} inRecord>
      {outcome?.error ? (
        <Callout tone="negative" role="alert" label="Delivery not replayed">
          {outcome.error}
        </Callout>
      ) : outcome ? (
        <p role="status" className="text-good text-small font-medium">
          Delivery replayed.
        </p>
      ) : null}
    </ListSection>
  )
}
