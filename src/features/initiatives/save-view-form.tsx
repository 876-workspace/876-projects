'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'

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
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Save view
      </Button>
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
          className="rounded-control border-line bg-raised text-fg min-h-11 border px-3"
        />
      </label>
      <Button type="submit" disabled={pending || !name.trim()}>
        Save
      </Button>
      <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      {error ? (
        <Callout tone="negative" role="alert" label="View not saved">
          {error}
        </Callout>
      ) : null}
    </form>
  )
}
