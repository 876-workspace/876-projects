'use client'

import { useState } from 'react'
import { client } from '@/lib/client'
import { Button } from '@/design-system/primitives/button'

export function PromoteReport({
  reportId,
  projectId,
}: {
  reportId: string
  projectId: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pageId, setPageId] = useState<string | null>(null)
  async function promote() {
    setBusy(true)
    setError(null)
    try {
      const result = await client.delivery.promoteReport(reportId)
      if (result.error) setError(result.error.message)
      else setPageId(result.data.pageId)
    } catch {
      setError('The report could not be promoted. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <Button size="sm" variant="secondary" disabled={busy} onClick={promote}>
        {busy ? 'Promoting…' : 'Promote to Docs'}
      </Button>
      {pageId ? (
        <p className="text-small">
          <a
            className="underline underline-offset-4"
            href={`/projects/${encodeURIComponent(projectId)}/docs/maintain`}
          >
            Docs draft ready for review
          </a>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
