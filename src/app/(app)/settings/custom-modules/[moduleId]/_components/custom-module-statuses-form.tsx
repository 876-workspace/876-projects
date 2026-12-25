'use client'

import type { CustomModuleStatus } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModuleStatusesClient } from '@/lib/client'

import { ProjectsStatusEditor } from './status-editor.js'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type StatusCategory = 'open' | 'in-progress' | 'done'

export function CustomModuleStatusesForm({
  moduleId,
  initial,
}: {
  moduleId: string
  initial: readonly CustomModuleStatus[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const raw = new FormData(event.currentTarget).get('statuses')
    let statuses: { key: string; label: string; category: StatusCategory }[]
    try {
      const parsed: unknown = JSON.parse(String(raw ?? '[]'))
      if (!Array.isArray(parsed)) throw new Error('invalid')
      statuses = parsed as typeof statuses
    } catch {
      setError({
        code: 'projects/custom-module-status-invalid',
        message: 'The status list could not be read.',
      })
      return
    }

    setPending(true)
    setError(null)
    setSaved(false)
    const result = await customModuleStatusesClient.replace(moduleId, statuses)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setSaved(true)
    unsaved.markClean()
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Statuses not saved">
          {error.message}
        </Callout>
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Statuses saved.
        </p>
      ) : null}
      <ProjectsStatusEditor
        initial={[...initial]
          .sort((a, b) => a.position - b.position)
          .map((status) => ({
            key: status.key,
            label: status.label,
            category: status.category,
            position: status.position,
          }))}
      />
      <div>
        <Button type="submit" loading={pending}>
          Save statuses
        </Button>
      </div>
    </form>
  )
}
