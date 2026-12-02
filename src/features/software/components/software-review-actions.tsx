'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'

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
        <Button
          type="button"
          disabled={busy}
          onClick={() => submit({ accept: true })}
        >
          Accept concept
        </Button>
      ) : null}
      <label className="flex flex-col gap-1">
        <span className="text-fg-muted text-caption font-medium">Name</span>
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={160}
        />
      </label>
      <Button
        type="button"
        variant="secondary"
        disabled={busy || !draft.trim() || draft.trim() === name}
        onClick={() => submit({ name: draft.trim() })}
      >
        Rename
      </Button>
      {error ? (
        <p role="alert" className="text-bad text-small w-full">
          {error}
        </p>
      ) : null}
    </div>
  )
}
