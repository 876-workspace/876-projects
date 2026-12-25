'use client'

import type {
  CustomModuleField,
  CustomModuleStatus,
  Layout,
} from '@876/projects/contracts'
import { ProjectsLayoutRenderer } from '@/features/projects/components/layout-renderer'
import { ProjectsRecordStatusBadge } from '@/features/projects/components/record-status-badge'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customRecordsClient } from '@/lib/client'
import { defaultStatusKey } from '@/lib/custom-modules/module-access'
import {
  fallbackRecordLayout,
  toLayoutFieldDescriptors,
  toRecordFieldInputs,
} from '@/lib/custom-modules/record-form-helpers'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function RecordCreateForm({
  moduleId,
  moduleKey,
  pluralName,
  projectId,
  fields,
  statuses,
  layout,
  cancelHref,
  successHrefBase,
}: {
  moduleId: string
  moduleKey: string
  pluralName: string
  projectId: string | null
  fields: readonly CustomModuleField[]
  statuses: readonly CustomModuleStatus[]
  layout: Layout | null
  cancelHref: string
  successHrefBase: string
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [statusKey, setStatusKey] = useState(defaultStatusKey(statuses))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const descriptors = toLayoutFieldDescriptors(fields)
  const effectiveLayout =
    layout ??
    fallbackRecordLayout(
      moduleKey,
      descriptors.map((field) => field.fieldKey)
    )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const values: Record<string, string | string[] | null> = {}
    for (const field of descriptors) {
      const all = data.getAll(field.fieldKey).map(String)
      values[field.fieldKey] =
        all.length === 0
          ? null
          : field.control.kind === 'multi-select'
            ? all
            : (all[0] ?? null)
    }
    const { title, fields: fieldInputs } = toRecordFieldInputs(values)
    if (title.trim() === '') {
      setError({
        code: 'projects/custom-record-invalid',
        message: 'Give the record a title.',
      })
      return
    }

    setPending(true)
    setError(null)
    const result = await customRecordsClient.create(moduleId, {
      ...(projectId ? { projectId } : {}),
      title: title.trim(),
      statusKey,
      fields: fieldInputs,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/custom-record-save-failed',
          message: 'The record could not be created.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push(`${successHrefBase}/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-6"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={`${pluralName} record not created`}
        >
          {error.message}
        </Callout>
      ) : null}
      <div className="max-w-2xl">
        <FormRow label="Status" htmlFor="record-status">
          <div className="flex items-center gap-3">
            <NativeSelect
              id="record-status"
              value={statusKey}
              onChange={(event) => setStatusKey(event.target.value)}
            >
              {statuses.map((status) => (
                <option key={status.key} value={status.key}>
                  {status.label}
                </option>
              ))}
            </NativeSelect>
            <ProjectsRecordStatusBadge
              statusKey={statusKey}
              statuses={statuses}
            />
          </div>
        </FormRow>
      </div>
      <ProjectsLayoutRenderer layout={effectiveLayout} fields={descriptors} />
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>
          Create record
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push(cancelHref)}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
