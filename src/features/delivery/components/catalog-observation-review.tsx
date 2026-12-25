'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { deliveryClient } from '@/lib/client/delivery'
import { ModelPicker } from '@/ai/catalog/model-picker'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'

export function CatalogObservationReview({
  observationId,
}: {
  observationId: string
}) {
  const router = useRouter()
  const [modelKey, setModelKey] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(action: 'resolve' | 'reject') {
    setPending(true)
    setError(null)
    try {
      const result = await deliveryClient.reconcileObservation(
        observationId,
        action === 'resolve' ? { action, modelKey, note } : { action, note }
      )
      if (result.error) setError(result.error.message)
      else router.refresh()
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-56 flex-col gap-1">
          <span className="text-fg-muted text-xs">Canonical model</span>
          <ModelPicker
            value={modelKey ? { modelKey } : null}
            onChange={(next) => setModelKey(next?.modelKey ?? '')}
            placeholder="Choose canonical model"
            disabled={pending}
          />
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-fg-muted text-xs">Resolution note</span>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            className="border-line h-control rounded-control border px-2"
          />
        </label>
        <ActionButton
          variant={null}
          size={null}
          busy={pending}
          type="button"
          disabled={!modelKey.trim()}
          onClick={() => void submit('resolve')}
        >
          Resolve
        </ActionButton>
        <ActionButton
          variant={null}
          size={null}
          busy={pending}
          type="button"

          onClick={() => void submit('reject')}
        >
          Reject
        </ActionButton>
      </div>
      {error ? (
        <Callout tone="negative" role="alert" label="Review could not be saved">
          {error}
        </Callout>
      ) : null}
    </div>
  )
}
