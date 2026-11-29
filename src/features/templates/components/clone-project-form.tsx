'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { templatesClient } from '@/lib/client/templates'
import { parseDateInput } from '@/lib/date-input'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

const START_ERROR: ClientAppError = {
  code: 'projects/project-clone-invalid-start',
  message: 'Enter a valid date for the new project to start from.',
}

export function CloneProjectForm({
  project,
}: {
  project: { id: string; name: string; key: string }
}) {
  const router = useRouter()
  const [name, setName] = useState(`${project.name} copy`)
  const [key, setKey] = useState(project.key)
  const [start, setStart] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !key.trim() || pending) return

    const startDate = start === '' ? undefined : parseDateInput(start)
    if (startDate === null) {
      setError(START_ERROR)
      return
    }

    setPending(true)
    setError(null)
    const result = await templatesClient.cloneProject(project.id, {
      name: name.trim(),
      key: key.trim(),
      ...(startDate === undefined ? {} : { startDate }),
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/project-clone-failed',
          message: 'The project could not be cloned.',
        }
      )
      return
    }

    router.push(`/projects/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label="Clone project"
    >
      {error ? (
        <ProjectsNotice
          title="The project could not be cloned"
          description={error.message}
        />
      ) : null}

      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading title="Clone project" />
        <div className="text-small flex flex-col gap-1">
          <p className="text-fg font-medium">Clone contents</p>
          <p className="text-fg-muted">
            Goals, task lists, work items, dependencies, and budget
            defaults are copied. Members, time entries, and comments are not
            copied. Leave the start date empty to keep the original schedule.
          </p>
        </div>

        <ProjectsFormRow label="Name" htmlFor="project-clone-name" required>
          <ProjectsInput
            id="project-clone-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </ProjectsFormRow>

        <ProjectsFormRow label="Key" htmlFor="project-clone-key" required>
          <ProjectsInput
            id="project-clone-key"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </ProjectsFormRow>

        <ProjectsFormRow
          label="Start date"
          htmlFor="project-clone-start"
          hint="Empty keeps the original dates."
        >
          <ProjectsInput
            id="project-clone-start"
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
            className="w-full sm:w-56"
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
            disabled={!name.trim() || !key.trim() || pending}
          >
            {pending ? 'Cloning…' : 'Clone'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
