'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { client } from '@/lib/client'
import { Input } from '@/design-system/forms/input'
import { ActionButton } from '@/design-system/primitives/action-button'

export function SourceReviewActions({
  projectId,
  entityRef,
  linkId,
  observedRevision,
  bindingKind,
}: {
  projectId: string
  entityRef: string
  linkId: string
  observedRevision: string | null
  bindingKind: string
}) {
  const router = useRouter()
  const [revision, setRevision] = useState(observedRevision ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [locator, setLocator] = useState('')

  async function submit(action: 'mark-current' | 'needs-review' | 'retarget') {
    setBusy(true)
    setError(null)
    const result = await client.software.reviewBinding(
      projectId,
      entityRef,
      linkId,
      action === 'mark-current'
        ? { action, observedRevision: revision }
        : action === 'retarget'
          ? { action, locator }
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
        <span className="text-fg-muted text-caption font-medium">
          Verified commit
        </span>
        <Input
          value={revision}
          onChange={(event) => setRevision(event.target.value)}
          placeholder="Full commit ID"
          className="w-72 max-w-full font-mono"
          aria-label="Verified commit"
        />
      </label>
      <ActionButton
        type="button"
        size="sm"
        variant="secondary"
        busy={busy}
        disabled={!/^[0-9a-f]{40,64}$/.test(revision)}
        onClick={() => submit('mark-current')}
      >
        Mark current
      </ActionButton>
      <ActionButton
        type="button"
        size="sm"
        variant="secondary"
        busy={busy}
        onClick={() => submit('needs-review')}
      >
        Needs review
      </ActionButton>
      {error ? (
        <p role="alert" className="text-bad text-caption w-full">
          {error}
        </p>
      ) : null}
      {bindingKind === 'path' ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption font-medium">
              Replacement repository path
            </span>
            <Input
              value={locator}
              onChange={(event) => setLocator(event.target.value)}
              maxLength={1024}
              aria-label="Replacement repository path"
            />
          </label>
          <ActionButton
            type="button"
            size="sm"
            variant="secondary"
            busy={busy}
            disabled={!locator.trim()}
            onClick={() => submit('retarget')}
          >
            Retarget path
          </ActionButton>
        </>
      ) : null}
    </div>
  )
}
