'use client'

import type { Layout, LayoutEntity } from '@876/projects/contracts'
import { ProjectsLayoutEditor } from '@/features/projects/components/layout-editor'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { layoutsClient } from '@/lib/client'
import type { LayoutDefinitionInput } from '@/types/layouts'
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

export function CustomModuleLayoutSection({
  moduleKey,
  pluralName,
  layout,
  availableFields,
}: {
  moduleKey: string
  pluralName: string
  layout: Layout | null
  availableFields: { fieldKey: string; label: string }[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState(layout?.name ?? `${pluralName} layout`)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)

  const entity = `custom-module:${moduleKey}` as LayoutEntity
  const initial: Layout =
    layout ??
    ({
      object: 'projects.layout',
      id: null,
      entity,
      workItemTypeId: null,
      name: `${pluralName} layout`,
      version: 1,
      isDefault: false,
      builtIn: false,
      sections: [
        {
          key: 'section-1',
          title: 'Details',
          columns: 1,
          fields: availableFields.map((field) => ({
            fieldKey: field.fieldKey,
            width: 1 as const,
            visible: true,
          })),
        },
      ],
      rules: [],
    } satisfies Layout)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !name.trim()) return
    const raw = String(
      new FormData(event.currentTarget).get('definition') ?? ''
    )
    let definition: LayoutDefinitionInput
    try {
      definition = JSON.parse(raw) as LayoutDefinitionInput
    } catch {
      setError({
        code: 'projects/layout-invalid',
        message: 'The layout definition could not be read.',
      })
      return
    }

    setPending(true)
    setError(null)
    setSaved(false)
    const result =
      layout?.id != null
        ? await layoutsClient.update(layout.id, {
            name: name.trim(),
            definition,
          })
        : await layoutsClient.create({
            entity,
            name: name.trim(),
            definition,
          })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/layout-save-failed',
          message: 'The layout could not be saved.',
        }
      )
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
      className="flex max-w-4xl flex-col gap-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Layout not saved">
          {error.message}
        </Callout>
      ) : null}
      {saved ? (
        <p role="status" className="text-good text-small font-medium">
          Layout saved.
        </p>
      ) : null}
      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Layout
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FormRow label="Name" htmlFor="module-layout-name" required>
              <Input
                id="module-layout-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </FormRow>
          </CardContent>
        </Card>
      </div>
      <ProjectsLayoutEditor
        initial={initial}
        availableFields={availableFields}
      />
      <div>
        <Button type="submit" loading={pending}>
          Save layout
        </Button>
      </div>
    </form>
  )
}
