'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function CreateTeamspaceForm() {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      {...unsaved.formProps}
      className="rounded-control border-line bg-raised grid gap-3 border p-4"
      onSubmit={async (event) => {
        event.preventDefault()
        setBusy(true)
        setError('')
        const form = new FormData(event.currentTarget)
        const name = String(form.get('name') ?? '')
        const result = await fetch('/api/docs-teamspaces', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            slug: String(form.get('slug') ?? ''),
            accessMode: String(form.get('accessMode') ?? 'open'),
            isDefault: form.get('isDefault') === 'on',
          }),
        })
        const payload = await result.json().catch(() => null)
        setBusy(false)
        if (!result.ok) {
          setError(payload?.error ?? 'Could not create Teamspace.')
          return
        }
        event.currentTarget.reset()
        unsaved.markClean()
        router.refresh()
      }}
    >
      {unsaved.prompt}
      <h2 className="text-fg text-small font-semibold">Create a Teamspace</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-caption grid gap-1">
          Name
          <input
            required
            name="name"
            className="rounded-control border-line bg-raised border px-3 py-2"
          />
        </label>
        <label className="text-caption grid gap-1">
          URL name
          <input
            required
            name="slug"
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            className="rounded-control border-line bg-raised border px-3 py-2"
          />
        </label>
      </div>
      <label className="text-caption grid gap-1">
        Navigation visibility
        <select
          name="accessMode"
          className="rounded-control border-line bg-raised border px-3 py-2"
        >
          <option value="open">Open</option>
          <option value="closed">Closed</option>
          <option value="private">Private</option>
        </select>
      </label>
      <label className="text-caption flex items-center gap-2">
        <input type="checkbox" name="isDefault" />
        Default Teamspace for eligible Projects members
      </label>
      {error ? (
        <p role="alert" className="text-danger text-caption">
          {error}
        </p>
      ) : null}
      <Button
        variant={null}
        size={null}
        loading={busy}
        type="submit"
        className="rounded-control bg-accent text-on-accent text-caption w-fit px-3 py-2"
      >
        Create Teamspace
      </Button>
    </form>
  )
}
