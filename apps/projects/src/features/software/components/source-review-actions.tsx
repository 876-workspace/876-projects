'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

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
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">
          Verified commit
        </span>
        <ProjectsInput
          value={revision}
          onChange={(event) => setRevision(event.target.value)}
          placeholder="Full commit ID"
          className="w-72 max-w-full font-mono"
          aria-label="Verified commit"
        />
      </label>
      <ProjectsButton
        type="button"
        size="sm"
        variant="secondary"
        disabled={busy || !/^[0-9a-f]{40,64}$/.test(revision)}
        onClick={() => submit('mark-current')}
      >
        Mark current
      </ProjectsButton>
      <ProjectsButton
        type="button"
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => submit('needs-review')}
      >
        Needs review
      </ProjectsButton>
      {error ? (
        <p role="alert" className="text-bad w-full text-[11.5px]">
          {error}
        </p>
      ) : null}
    </div>
  )
}
