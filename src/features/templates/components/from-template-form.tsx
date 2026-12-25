'use client'

import type { TemplateIncludeFlags } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type ChangeEvent, type FormEvent } from 'react'

import { templatesClient } from '@/lib/client/templates'
import { parseDateInput } from '@/lib/date-input'

import { ProjectsInstantiateOptions } from './instantiate-options.js'
import { templatePreviewHref } from '../template-preview-query.js'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type FromTemplateOption = {
  id: string
  key: string
  name: string
}

export type FromTemplateInitial = {
  templateId: string
  start: string
  include: Required<TemplateIncludeFlags>
}

function includeFromForm(
  form: HTMLFormElement
): Required<TemplateIncludeFlags> {
  const data = new FormData(form)
  return {
    includeWorkItems: data.get('includeWorkItems') === 'true',
    includeDependencies: data.get('includeDependencies') === 'true',
    includeBudgets: data.get('includeBudgets') === 'true',
  }
}

/** Creates one idempotency key per mount, so a retried submit replays safely. */
function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`
}

export function FromTemplateForm({
  templates,
  initial,
}: {
  templates: readonly FromTemplateOption[]
  initial: FromTemplateInitial
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [templateId, setTemplateId] = useState(initial.templateId)
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [start, setStart] = useState(initial.start)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [idempotencyKey] = useState(newIdempotencyKey)

  function syncPreview(
    nextTemplateId: string,
    nextStart: string,
    include: Required<TemplateIncludeFlags>
  ) {
    if (nextTemplateId === '') return
    router.replace(
      templatePreviewHref({
        templateId: nextTemplateId,
        start: nextStart,
        include,
      }),
      { scroll: false }
    )
  }

  function onTemplateChange(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value
    setTemplateId(next)
    if (event.target.form)
      syncPreview(next, start, includeFromForm(event.target.form))
  }

  function onStartChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value
    setStart(next)
    if (event.target.form)
      syncPreview(templateId, next, includeFromForm(event.target.form))
  }

  function onFlagsChange(event: ChangeEvent<HTMLDivElement>) {
    const form = (event.target as Element).closest('form')
    if (form) syncPreview(templateId, start, includeFromForm(form))
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const form = event.currentTarget
    const include = includeFromForm(form)
    const startDate = parseDateInput(start)
    const trimmedKey = key.trim()

    if (templateId === '') {
      setError({
        code: 'projects/from-template-missing-template',
        message: 'Choose the template to create the project from.',
      })
      return
    }
    if (!name.trim()) {
      setError({
        code: 'projects/from-template-missing-name',
        message: 'Enter a name for the new project.',
      })
      return
    }
    if (startDate === null) {
      setError({
        code: 'projects/from-template-invalid-start',
        message: 'Enter a valid start date for the new project.',
      })
      return
    }

    setPending(true)
    setError(null)
    const result = await templatesClient.instantiate(templateId, {
      name: name.trim(),
      ...(trimmedKey === '' ? {} : { key: trimmedKey }),
      startDate,
      idempotencyKey,
      ...include,
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/from-template-failed',
          message: 'The project could not be created.',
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
      aria-label="New project from template"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The project could not be created"
        >
          {error.message}
        </Callout>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            New project from template
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormRow label="Template" htmlFor="from-template-id" required>
            <NativeSelect
              id="from-template-id"
              value={templateId}
              onChange={onTemplateChange}
              className="w-full"
            >
              <option value="">Choose a template</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {`${template.name} (${template.key})`}
                </option>
              ))}
            </NativeSelect>
          </FormRow>

          <FormRow label="Name" htmlFor="from-template-name" required>
            <Input
              id="from-template-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Console Revamp"
              autoFocus
            />
          </FormRow>

          <div className="grid gap-5 sm:grid-cols-2">
            <FormRow
              label="Key"
              htmlFor="from-template-key"
              hint="Empty derives one from the name."
            >
              <Input
                id="from-template-key"
                value={key}
                onChange={(event) => setKey(event.target.value)}
              />
            </FormRow>
            <FormRow label="Start date" htmlFor="from-template-start" required>
              <Input
                id="from-template-start"
                type="date"
                value={start}
                onChange={onStartChange}
              />
            </FormRow>
          </div>

          <div onChange={onFlagsChange}>
            <ProjectsInstantiateOptions defaultValues={initial.include} />
          </div>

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
              disabled={templateId === '' || !name.trim()}
            >
              Create
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
