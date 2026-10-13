'use client'

import type { MilestoneDetail } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { milestonesClient } from '@/lib/client'

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function CloneMilestoneForm({
  milestone,
}: {
  milestone: MilestoneDetail
}) {
  const router = useRouter()
  const [name, setName] = useState(`${milestone.name} copy`)
  const [key, setKey] = useState(`${milestone.key}-copy`)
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
    const result = await milestonesClient.clone(milestone.id, {
      key: resolvedKey,
      name: name.trim(),
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/milestone-clone-failed',
          message: 'The milestone could not be cloned.',
        }
      )
      return
    }

    router.push(`/milestones/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      {error ? (
        <ProjectsNotice
          title="Milestone not cloned"
          description={error.message}
        />
      ) : null}
      <div className="border-line border-y py-3">
        <p className="text-fg text-[13px] font-medium">Clone configuration</p>
        <p className="text-fg-muted mt-1 text-[12.5px]">
          Description, owner, dates, order and Milestone custom-field values are
          copied. Work items, comments and activity are not copied. The new
          Milestone starts open.
        </p>
      </div>
      <ProjectsFormRow label="Name" htmlFor="milestone-clone-name" required>
        <ProjectsInput
          id="milestone-clone-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </ProjectsFormRow>
      <ProjectsFormRow label="Key" htmlFor="milestone-clone-key" required>
        <ProjectsInput
          id="milestone-clone-key"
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
          {pending ? 'Cloning…' : 'Clone milestone'}
        </ProjectsButton>
      </div>
    </form>
  )
}
