'use client'

import type { Cycle, Project } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { cyclesClient } from '@/lib/client/cycles'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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
  const unsaved = useUnsavedChanges()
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

    unsaved.markClean()
    router.push(`/cycles/${encodeURIComponent(result.data.id)}`)
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="max-w-3xl space-y-5"
      aria-label={editing ? 'Edit cycle' : 'New cycle'}
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The cycle could not be saved"
        >
          {error.message}
        </Callout>
      ) : null}

      <FormRow label="Project" htmlFor="cycle-project">
        <RecordSelect
          kind="project"
          id="cycle-project"
          value={projectId}
          onValueChange={(next) => setProjectId(next)}
          options={props.projects.map((item) => ({
            value: item.id,
            name: item.name,
          }))}
          placeholder="No project"
          clearLabel="No project"
        />
      </FormRow>

      <FormRow label="Name" htmlFor="cycle-name" required>
        <Input
          id="cycle-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Sprint 12"
          autoFocus
        />
      </FormRow>

      <FormRow label="Description" htmlFor="cycle-description">
        <Textarea
          id="cycle-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
        />
      </FormRow>

      <FormRow label="Focus" htmlFor="cycle-focus">
        <Textarea
          id="cycle-focus"
          value={focus}
          onChange={(event) => setGoal(event.target.value)}
          rows={3}
        />
      </FormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormRow label="Starts" htmlFor="cycle-starts-at" required>
          <Input
            id="cycle-starts-at"
            type="date"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </FormRow>
        <FormRow label="Ends" htmlFor="cycle-ends-at" required>
          <Input
            id="cycle-ends-at"
            type="date"
            value={endsAt}
            onChange={(event) => setEndsAt(event.target.value)}
          />
        </FormRow>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          loading={pending}
          disabled={!name.trim() || !startsAt || !endsAt}
        >
          {editing ? 'Edit' : 'Add'}
        </Button>
      </div>
    </form>
  )
}
