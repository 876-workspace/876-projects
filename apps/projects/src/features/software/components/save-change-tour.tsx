'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { request } from '@/lib/client/request'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <div className="mb-6 flex flex-col gap-2">
      <div>
        <ProjectsButton type="button" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save as durable explainer'}
        </ProjectsButton>
      </div>
      {error ? (
        <ProjectsNotice
          title="The explainer was not saved"
          description={error}
        />
      ) : null}
    </div>
  )
}
