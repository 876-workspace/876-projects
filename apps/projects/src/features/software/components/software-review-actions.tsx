'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

export function SoftwareReviewActions({
  projectId,
  entityRef,
  name,
  revision,
  proposed,
}: {
  projectId: string
  entityRef: string
  name: string
  revision: number
  proposed: boolean
}) {
  const router = useRouter()
  const [draft, setDraft] = useState(name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(input: { name?: string; accept?: boolean }) {
    setBusy(true)
    setError(null)
    const result = await client.software.review(projectId, entityRef, {
      expectedRevision: revision,
      ...input,
    })
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    router.refresh()
  }

  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      {proposed ? (
        <ProjectsButton
          type="button"
          disabled={busy}
          onClick={() => submit({ accept: true })}
        >
          Accept concept
        </ProjectsButton>
      ) : null}
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-[11.5px] font-medium">Name</span>
        <ProjectsInput
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={160}
        />
      </label>
      <ProjectsButton
        type="button"
        variant="secondary"
        disabled={busy || !draft.trim() || draft.trim() === name}
        onClick={() => submit({ name: draft.trim() })}
      >
        Rename
      </ProjectsButton>
      {error ? (
        <p role="alert" className="text-bad w-full text-[12.5px]">
          {error}
        </p>
      ) : null}
    </div>
  )
}
