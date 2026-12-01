'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { deliveryClient } from '@/lib/client/delivery'
import { AI_MODEL_KEY_MAX } from '@876/projects/ai-runtime'
import { Callout } from '@/design-system/data/callout'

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
      <div className="flex flex-wrap gap-2">
        <label>
          Canonical model key{' '}
          <input
            value={modelKey}
            onChange={(event) => setModelKey(event.target.value)}
            maxLength={AI_MODEL_KEY_MAX}
            className="border-line rounded border p-1"
          />
        </label>
        <label>
          Resolution note{' '}
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            className="border-line rounded border p-1"
          />
        </label>
        <button
          disabled={pending || !modelKey.trim()}
          onClick={() => void submit('resolve')}
        >
          Resolve
        </button>
        <button disabled={pending} onClick={() => void submit('reject')}>
          Reject
        </button>
      </div>
      {error ? (
        <Callout tone="negative" role="alert" label="Review could not be saved">
          {error}
        </Callout>
      ) : null}
    </div>
  )
}
