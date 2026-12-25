'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { templatesClient } from '@/lib/client/templates'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function SaveAsTemplateForm({
  project,
  teams = [],
}: {
  project: { id: string; name: string }
  teams?: readonly { id: string; name: string }[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [key, setKey] = useState('')
  const [teamId, setTeamId] = useState('')
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const resolvedKey = keyFromName(key)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resolvedKey || !name.trim() || pending) return

    setPending(true)
    setError(null)
    const result = await templatesClient.saveAsTemplate(project.id, {
      ...(teamId ? { teamId } : {}),
      key: resolvedKey,
      name: name.trim(),
      description: description.trim() || null,
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/template-save-failed',
          message: 'The template could not be saved.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push(`/settings/templates/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label="Save as template"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The template could not be saved"
        >
          {error.message}
        </Callout>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Save as template
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="text-small flex flex-col gap-1">
            <p className="text-fg font-medium">Template contents</p>
            <p className="text-fg-muted">
              Goals, task lists, work items, dependencies, and budget defaults
              are captured with dates as offsets in days. Members, time entries,
              and comments are never captured.
            </p>
          </div>

          {teams.length ? (
            <FormRow label="Available to" htmlFor="template-team">
              <RecordSelect
                kind="team"
                id="template-team"
                value={teamId}
                onValueChange={(next) => setTeamId(next)}
                options={teams.map((item) => ({
                  value: item.id,
                  name: item.name,
                }))}
                placeholder="Workspace"
                clearLabel="Workspace"
              />
            </FormRow>
          ) : null}

          <FormRow
            label="Key"
            htmlFor="template-key"
            required
            hint="Use lowercase letters, numbers and dashes. The key must be unique in this scope."
          >
            <Input
              id="template-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={keyFromName(name)}
              autoFocus
            />
          </FormRow>

          <FormRow label="Name" htmlFor="template-name" required>
            <Input
              id="template-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormRow>

          <FormRow label="Description" htmlFor="template-description">
            <Textarea
              id="template-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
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
              disabled={!resolvedKey || !name.trim()}
            >
              Save
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
