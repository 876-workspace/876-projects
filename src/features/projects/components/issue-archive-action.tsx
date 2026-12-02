'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

export function IssueArchiveAction({
  identifier,
  archived,
}: {
  identifier: string
  archived: boolean
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function mutate() {
    setSaving(true)
    setError(null)
    try {
      const result = await fetch(
        `/api/issues/${encodeURIComponent(identifier)}/${archived ? 'restore' : 'archive'}`,
        { method: 'POST' }
      )
      const body = await result.json()
      if (!result.ok) {
        setError(
          body.error?.message ?? body.error ?? 'The issue could not be updated.'
        )
        return
      }
      router.refresh()
    } catch {
      setError('The issue could not be updated. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="mb-4 space-y-2">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The issue could not be updated"
        >
          {error}
        </Callout>
      ) : null}
      <Button variant="secondary" disabled={saving} onClick={mutate}>
        {saving ? 'Saving…' : archived ? 'Restore issue' : 'Archive issue'}
      </Button>
    </div>
  )
}
