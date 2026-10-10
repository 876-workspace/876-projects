'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'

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
    <div className="mt-4 flex flex-wrap items-end gap-3 text-sm">
      {proposed ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => submit({ accept: true })}
          className="rounded-md border px-3 py-2 disabled:opacity-50"
        >
          Accept concept
        </button>
      ) : null}
      <label className="flex flex-col gap-1">
        <span>Name</span>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="bg-background rounded-md border px-3 py-2"
          maxLength={160}
        />
      </label>
      <button
        type="button"
        disabled={busy || !draft.trim() || draft.trim() === name}
        onClick={() => submit({ name: draft.trim() })}
        className="rounded-md border px-3 py-2 disabled:opacity-50"
      >
        Rename
      </button>
      {error ? (
        <p role="alert" className="text-destructive w-full">
          {error}
        </p>
      ) : null}
    </div>
  )
}
