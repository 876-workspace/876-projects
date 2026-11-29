'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { request } from '@/lib/client/request'

/** Saves the current filters, grouping and sort as a shared tenant view. */
export function SaveViewForm({
  filters,
  display,
}: {
  filters: Record<string, unknown>
  display: Record<string, unknown>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open)
    return (
      <ProjectsButton
        type="button"
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        Save view
      </ProjectsButton>
    )

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault()
        if (pending || !name.trim()) return
        setPending(true)
        setError(null)
        const result = await request('/api/initiatives/views', {
          method: 'POST',
          body: JSON.stringify({
            name,
            filters,
            display,
            visibility: 'shared',
          }),
        })
        setPending(false)
        if (result.error) return setError(result.error.message)
        setOpen(false)
        setName('')
        router.refresh()
      }}
    >
      <label className="text-caption flex items-center gap-2">
        <span className="sr-only">View name</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="View name"
          maxLength={100}
          className="rounded-control border-line bg-surface text-fg min-h-11 border px-3"
        />
      </label>
      <ProjectsButton type="submit" disabled={pending || !name.trim()}>
        Save
      </ProjectsButton>
      <ProjectsButton
        type="button"
        variant="secondary"
        onClick={() => setOpen(false)}
      >
        Cancel
      </ProjectsButton>
      {error ? (
        <ProjectsNotice title="View not saved" description={error} />
      ) : null}
    </form>
  )
}
