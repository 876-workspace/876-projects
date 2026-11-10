'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  FINDING_DISMISS_REASONS,
  type FindingDismissReason,
  type FindingStatus,
  type UpdateFindingInput,
} from '@876/projects/reviews'

/**
 * Status actions for one finding. Hidden without write permission; the API
 * still decides every transition.
 */
export function FindingActions({
  findingId,
  status,
  canWrite,
}: {
  findingId: string
  status: FindingStatus
  canWrite: boolean
}) {
  const router = useRouter()
  const [note, setNote] = useState('')
  const [reason, setReason] = useState<FindingDismissReason>('review_error')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!canWrite || status === 'verified' || status === 'dismissed') return null

  async function apply(input: UpdateFindingInput) {
    setBusy(true)
    setError(null)
    try {
      const result = await client.reviews.updateFinding(findingId, input)
      if (result.error) setError(result.error.message)
      else router.refresh()
    } catch {
      setError('The finding could not be updated. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const trimmed = note.trim() || null
  return (
    <div className="mt-2 flex flex-col gap-2">
      <label className="text-caption text-fg-muted flex flex-col gap-1">
        Note
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="border-line bg-surface text-small rounded-md border px-2 py-1"
        />
      </label>
      <label className="text-caption text-fg-muted flex flex-col gap-1">
        Dismiss reason
        <select
          value={reason}
          onChange={(event) =>
            setReason(event.target.value as FindingDismissReason)
          }
          className="border-line bg-surface text-small rounded-md border px-2 py-1"
        >
          {FINDING_DISMISS_REASONS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {status === 'open' ? (
          <ProjectsButton
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => apply({ status: 'addressed', note: trimmed })}
          >
            Mark addressed
          </ProjectsButton>
        ) : null}
        <ProjectsButton
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => apply({ status: 'verified', note: trimmed })}
        >
          Mark verified
        </ProjectsButton>
        <ProjectsButton
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() =>
            apply({ status: 'dismissed', note: trimmed, dismissReason: reason })
          }
        >
          Dismiss
        </ProjectsButton>
      </div>
      {error ? (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
