'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { request } from '@/lib/client/request'

export function SaveChangeTour({
  projectId,
  issueRef,
  runId,
}: {
  projectId: string
  issueRef: string
  runId: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setError(null)
    const result = await request<{ pageId: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/software/change-tours/${encodeURIComponent(issueRef)}/save`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId }),
      }
    )
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    router.push(
      `/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(result.data.pageId)}`
    )
  }

  return (
    <div className="mb-6">
      <button
        type="button"
        disabled={busy}
        onClick={save}
        className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save as durable explainer'}
      </button>
      {error ? (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {error}
        </p>
      ) : null}
    </div>
  )
}
