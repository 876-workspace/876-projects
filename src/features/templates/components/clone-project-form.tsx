'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { templatesClient } from '@/lib/client/templates'
import { parseDateInput } from '@/lib/date-input'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const START_ERROR: ClientAppError = {
  code: 'projects/project-clone-invalid-start',
  message: 'Enter a valid date for the new project to start from.',
}

export function CloneProjectForm({
  project,
}: {
  project: { id: string; name: string; key: string }
}) {
  const unsaved = useUnsavedChanges()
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

    unsaved.markClean()
    router.push(`/projects/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label="Clone project"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The project could not be cloned"
        >
          {error.message}
        </Callout>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Clone project
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="text-small flex flex-col gap-1">
            <p className="text-fg font-medium">Clone contents</p>
            <p className="text-fg-muted">
              Goals, task lists, work items, dependencies, and budget defaults
              are copied. Members, time entries, and comments are not copied.
              Leave the start date empty to keep the original schedule.
            </p>
          </div>

          <FormRow label="Name" htmlFor="project-clone-name" required>
            <Input
              id="project-clone-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </FormRow>

          <FormRow label="Key" htmlFor="project-clone-key" required>
            <Input
              id="project-clone-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </FormRow>

          <FormRow
            label="Start date"
            htmlFor="project-clone-start"
            hint="Empty keeps the original dates."
          >
            <Input
              id="project-clone-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className="w-full sm:w-56"
            />
          </FormRow>

          <div className="flex justify-end gap-2">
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
              disabled={!name.trim() || !key.trim()}
            >
              Clone
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
