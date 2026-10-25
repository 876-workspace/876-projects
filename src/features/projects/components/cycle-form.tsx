'use client'

import type { Cycle, Project } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { cyclesClient } from '@/lib/client/cycles'

type Props =
  | {
      mode: 'create'
      projects: readonly Project[]
      cycle?: never
    }
  | {
      mode: 'edit'
      projects: readonly Project[]
      cycle: Cycle
    }

function dateInput(timestamp: number | null | undefined) {
  if (!timestamp) return ''
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function dateTimestamp(value: string) {
  if (!value) return null
  return Math.floor(new Date(`${value}T00:00:00Z`).getTime() / 1000)
}

export function CycleForm(props: Props) {
  const router = useRouter()
  const editing = props.mode === 'edit'
  const cycle = editing ? props.cycle : null
  const [projectId, setProjectId] = useState(cycle?.projectId ?? '')
  const [name, setName] = useState(cycle?.name ?? '')
  const [description, setDescription] = useState(cycle?.description ?? '')
  const [focus, setGoal] = useState(cycle?.focus ?? '')
  const [startsAt, setStartsAt] = useState(dateInput(cycle?.startsAt))
  const [endsAt, setEndsAt] = useState(dateInput(cycle?.endsAt))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !startsAt || !endsAt || pending) return

    const startTimestamp = dateTimestamp(startsAt)
    const endTimestamp = dateTimestamp(endsAt)
    if (!startTimestamp || !endTimestamp || endTimestamp <= startTimestamp) {
      setError({
        code: 'projects/cycle-invalid-dates',
        message: 'The cycle end must be after its start.',
      })
      return
    }

    setPending(true)
    setError(null)

    const common = {
      name: name.trim(),
      description: description.trim() || null,
      focus: focus.trim() || null,
      startsAt: startTimestamp,
      endsAt: endTimestamp,
    }

    const result =
      props.mode === 'edit'
        ? await cyclesClient.update(props.cycle.id, {
            ...common,
            projectId: projectId || null,
          })
        : await cyclesClient.create({
            ...common,
            projectId: projectId || null,
          })

    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/cycle-save-failed',
          message: 'The cycle could not be saved.',
        }
      )
      return
    }

    router.push(`/cycles/${encodeURIComponent(result.data.id)}`)
  }

  return (
    <form
      onSubmit={onSubmit}
      className="max-w-3xl space-y-5"
      aria-label={editing ? 'Edit cycle' : 'New cycle'}
    >
      {error ? (
        <ProjectsNotice
          title="The cycle could not be saved"
          description={error.message}
        />
      ) : null}

      <ProjectsFormRow label="Project" htmlFor="cycle-project">
        <ProjectsNativeSelect
          id="cycle-project"
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          className="w-full"
        >
          <option value="">No project</option>
          {props.projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </ProjectsNativeSelect>
      </ProjectsFormRow>

      <ProjectsFormRow label="Name" htmlFor="cycle-name" required>
        <ProjectsInput
          id="cycle-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Sprint 12"
          autoFocus
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Description" htmlFor="cycle-description">
        <ProjectsTextarea
          id="cycle-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Focus" htmlFor="cycle-focus">
        <ProjectsTextarea
          id="cycle-focus"
          value={focus}
          onChange={(event) => setGoal(event.target.value)}
          rows={3}
        />
      </ProjectsFormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <ProjectsFormRow label="Starts" htmlFor="cycle-starts-at" required>
          <ProjectsInput
            id="cycle-starts-at"
            type="date"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </ProjectsFormRow>
        <ProjectsFormRow label="Ends" htmlFor="cycle-ends-at" required>
          <ProjectsInput
            id="cycle-ends-at"
            type="date"
            value={endsAt}
            onChange={(event) => setEndsAt(event.target.value)}
          />
        </ProjectsFormRow>
      </div>

      <div className="flex justify-end gap-2 pt-2">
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
          disabled={!name.trim() || !startsAt || !endsAt || pending}
        >
          {pending ? 'Saving…' : editing ? 'Edit' : 'Add'}
        </ProjectsButton>
      </div>
    </form>
  )
}
