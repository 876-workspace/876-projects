'use client'

import type { WebhookDelivery } from '@/features/platform/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { webhookEndpointsClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type Props = {
  deliveries: readonly WebhookDelivery[]
}

export function WebhookDeliveryManager({ deliveries }: Props) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [replayedId, setReplayedId] = useState<string | null>(null)

  const replayable = deliveries.filter(
    (delivery) => delivery.status === 'failed'
  )
  if (replayable.length === 0) return null

  async function replay(deliveryId: string) {
    if (pendingId) return
    setPendingId(deliveryId)
    setError(null)
    setReplayedId(null)
    const result = await webhookEndpointsClient.replay(deliveryId)
    setPendingId(null)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/webhook-replay-failed',
        message: result.error?.message ?? 'The delivery could not be replayed.',
      })
      return
    }
    setReplayedId(deliveryId)
    router.refresh()
  }

  return (
    <section
      aria-label="Replay failed deliveries"
      className="flex flex-col gap-2"
    >
      {error ? (
        <ProjectsNotice
          title="Delivery not replayed"
          description={error.message}
        />
      ) : null}
      {replayedId ? (
        <p role="status" className="text-good text-small font-medium">
          Delivery replayed.
        </p>
      ) : null}
      {replayable.map((delivery) => (
        <div
          key={delivery.id}
          data-slot="webhook-delivery-manage-row"
          className="border-line flex flex-wrap items-center gap-2 rounded-[14px] border px-4 py-2.5"
        >
          <span className="text-fg text-caption min-w-0 flex-1 truncate font-mono">
            {delivery.eventType} · attempt {delivery.attempt}
          </span>
          <ProjectsButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={pendingId === delivery.id}
            onClick={() => void replay(delivery.id)}
          >
            Replay
          </ProjectsButton>
        </div>
      ))}
    </section>
  )
}
