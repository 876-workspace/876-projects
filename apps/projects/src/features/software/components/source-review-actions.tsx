'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'

export function SourceReviewActions({
  projectId,
  entityRef,
  linkId,
  observedRevision,
}: {
  projectId: string
  entityRef: string
  linkId: string
  observedRevision: string | null
}) {
  const router = useRouter()
  const [revision, setRevision] = useState(observedRevision ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(action: 'mark-current' | 'needs-review') {
    setBusy(true)
    setError(null)
    const result = await client.software.reviewBinding(
      projectId,
      entityRef,
      linkId,
      action === 'mark-current'
        ? { action, observedRevision: revision }
        : { action }
    )
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    router.refresh()
  }

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs">
        <span>Verified commit</span>
        <input
          value={revision}
          onChange={(event) => setRevision(event.target.value)}
          placeholder="Full commit ID"
          className="bg-background w-72 max-w-full rounded-md border px-2 py-1 font-mono text-xs"
          aria-label="Verified commit"
        />
      </label>
      <button
        type="button"
        disabled={busy || !/^[0-9a-f]{40,64}$/.test(revision)}
        onClick={() => submit('mark-current')}
        className="rounded-md border px-2 py-1 text-xs disabled:opacity-50"
      >
        Mark current
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => submit('needs-review')}
        className="rounded-md border px-2 py-1 text-xs disabled:opacity-50"
      >
        Needs review
      </button>
      {error ? (
        <p role="alert" className="text-destructive w-full text-xs">
          {error}
        </p>
      ) : null}
    </div>
  )
}
