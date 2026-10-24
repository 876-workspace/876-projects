'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
        <ProjectsNotice
          title="The issue could not be updated"
          description={error}
        />
      ) : null}
      <ProjectsButton variant="secondary" disabled={saving} onClick={mutate}>
        {saving ? 'Saving…' : archived ? 'Restore issue' : 'Archive issue'}
      </ProjectsButton>
    </div>
  )
}
