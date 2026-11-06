'use client'

import type { Label } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { labelsClient } from '@/lib/client'

type Pending = { parentId: string | null; message: string }

/** Moves one label into or out of a group; offers "keep latest" on a conflict. */
export function LabelGroupSelect({
  label,
  groups,
}: {
  label: Label
  groups: readonly Label[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Pending | null>(null)

  async function move(parentId: string | null, resolve?: 'keep-latest') {
    setBusy(true)
    setError(null)
    const result = await labelsClient.update(
      label.id,
      { parentId },
      resolve ? { resolve } : {}
    )
    setBusy(false)
    if (!result.error) {
      setConflict(null)
      router.refresh()
      return
    }
    if (result.error.code === 'projects/label-group-conflict') {
      setConflict({ parentId, message: result.error.message })
      return
    }
    setConflict(null)
    setError(result.error.message)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <ProjectsNativeSelect
        aria-label={`Group for ${label.name}`}
        value={label.parentId ?? ''}
        disabled={busy}
        onChange={(event) => void move(event.target.value || null)}
      >
        <option value="">No group</option>
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </ProjectsNativeSelect>
      {conflict ? (
        <div role="alert" className="text-bad text-caption flex flex-col gap-1">
          <p>Conflict: {conflict.message}</p>
          <div className="flex gap-2">
            <ProjectsButton
              size="sm"
              disabled={busy}
              onClick={() => void move(conflict.parentId, 'keep-latest')}
            >
              Keep latest
            </ProjectsButton>
            <ProjectsButton
              size="sm"
              variant="secondary"
              onClick={() => setConflict(null)}
            >
              Cancel
            </ProjectsButton>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
    </div>
  )
}
