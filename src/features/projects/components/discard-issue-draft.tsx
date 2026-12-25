'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

export function DiscardIssueDraft({
  id,
  revision,
}: {
  id: string
  revision: number
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function discard() {
    if (saving) return
    setSaving(true)
    try {
      const result = await request<{ deleted: true }>(
        `/api/issue-drafts/${encodeURIComponent(id)}?revision=${revision}`,
        { method: 'DELETE' }
      )
      if (!result.data?.deleted)
        setError(result.error?.message ?? 'Could not discard this draft.')
      else router.refresh()
    } catch {
      setError('Could not discard this draft.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {confirming ? (
        <>
          <ActionButton
            type="button"
            size="sm"
            variant="destructive"
            busy={saving}
            onClick={discard}
          >
            Confirm discard
          </ActionButton>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            variant="ghost"
            onClick={() => {
              setConfirming(false)
              setError('')
            }}
          >
            Keep draft
          </Button>
        </>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setConfirming(true)}
        >
          Discard
        </Button>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  )
}
