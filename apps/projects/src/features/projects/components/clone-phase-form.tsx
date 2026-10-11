'use client'

import type { MilestoneDetail } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { phasesClient } from '@/lib/client'

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function ClonePhaseForm({ phase }: { phase: MilestoneDetail }) {
  const router = useRouter()
  const [name, setName] = useState(`${phase.name} copy`)
  const [key, setKey] = useState(`${phase.key}-copy`)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const resolvedKey = keyFromName(key || name)
    if (!name.trim() || !resolvedKey || pending) return

    setPending(true)
    setError(null)
    const result = await phasesClient.clone(phase.id, {
      key: resolvedKey,
      name: name.trim(),
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/phase-clone-failed',
          message: 'The phase could not be cloned.',
        }
      )
      return
    }

    router.push(`/phases/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      {error ? (
        <ProjectsNotice title="Phase not cloned" description={error.message} />
      ) : null}
      <ProjectsCard>
        <p className="text-fg text-[13px] font-medium">Clone configuration</p>
        <p className="text-fg-muted mt-1 text-[12.5px]">
          Description, owner, dates, order and Phase custom-field values are
          copied. Work items, comments and activity are not copied. The new
          Phase starts open.
        </p>
      </ProjectsCard>
      <ProjectsFormRow label="Name" htmlFor="phase-clone-name" required>
        <ProjectsInput
          id="phase-clone-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </ProjectsFormRow>
      <ProjectsFormRow label="Key" htmlFor="phase-clone-key" required>
        <ProjectsInput
          id="phase-clone-key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={keyFromName(name)}
        />
      </ProjectsFormRow>
      <div className="flex justify-end gap-2">
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancel
        </ProjectsButton>
        <ProjectsButton
          type="submit"
          disabled={pending || !name.trim() || !keyFromName(key || name)}
        >
          {pending ? 'Cloning…' : 'Clone phase'}
        </ProjectsButton>
      </div>
    </form>
  )
}
