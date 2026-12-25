'use client'

import type { ProjectCustomField } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { projectCustomFieldsClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { SectionHeading } from '@/components/patterns/section'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'select'
  | 'multi-select'
  | 'user'
  | 'url'

const FIELD_TYPES: readonly FieldType[] = [
  'text',
  'textarea',
  'number',
  'decimal',
  'boolean',
  'date',
  'select',
  'multi-select',
  'user',
  'url',
]

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function parseOptions(value: string) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((label) => ({ key: keyFromName(label), label }))
}

export function ProjectCustomFieldSettings({
  fields,
}: {
  fields: readonly ProjectCustomField[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  const [fieldType, setFieldType] = useState<FieldType>('text')
  const [optionsText, setOptionsText] = useState('')
  const [required, setRequired] = useState(false)
  const [description, setDescription] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [editRequired, setEditRequired] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const optionField = fieldType === 'select' || fieldType === 'multi-select'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!label.trim() || pending) return
    const resolvedKey = keyFromName(key || label)
    const options = optionField ? parseOptions(optionsText) : undefined
    if (!resolvedKey || (optionField && (!options || options.length === 0)))
      return

    setPending(true)
    setError(null)
    const result = await projectCustomFieldsClient.create({
      key: resolvedKey,
      label: label.trim(),
      fieldType,
      ...(options ? { options } : {}),
      required,
      description: description.trim() || null,
    })
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }

    setLabel('')
    setKey('')
    setFieldType('text')
    setOptionsText('')
    setRequired(false)
    setDescription('')
    unsaved.markClean()
    router.refresh()
  }

  function startEdit(field: ProjectCustomField) {
    setEditingId(field.id)
    setEditLabel(field.label)
    setEditRequired(field.required)
    setError(null)
  }

  async function saveEdit(field: ProjectCustomField) {
    if (!editLabel.trim() || pending) return
    setPending(true)
    setError(null)
    const result = await projectCustomFieldsClient.update(field.id, {
      label: editLabel.trim(),
      required: editRequired,
    })
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setEditingId(null)
    router.refresh()
  }

  async function remove(id: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await projectCustomFieldsClient.delete(id)
    setPending(false)
    if (result.error) setError(result.error)
    else router.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <Callout tone="negative" role="alert" label="Project fields not saved">
          {error.message}
        </Callout>
      ) : null}

      <form
        {...unsaved.formProps}
        onSubmit={submit}
        className="flex max-w-2xl min-w-0 flex-col gap-4"
      >
        {unsaved.prompt}
        <Card>
          <CardContent className="flex flex-col gap-4">
            <div>
              <SectionHeading title="Add Project field" />
              <p className="text-fg-muted mt-1 text-xs">
                These fields apply to Projects only and do not appear on work
                items.
              </p>
            </div>
            <FormRow label="Label" htmlFor="project-field-label" required>
              <Input
                id="project-field-label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </FormRow>
            <FormRow label="Key" htmlFor="project-field-key">
              <Input
                id="project-field-key"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={keyFromName(label) || 'auto-generated'}
              />
            </FormRow>
            <FormRow label="Field type" htmlFor="project-field-type" required>
              <NativeSelect
                id="project-field-type"
                value={fieldType}
                onChange={(event) =>
                  setFieldType(event.target.value as FieldType)
                }
                className="w-full"
              >
                {FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </NativeSelect>
            </FormRow>
            {optionField ? (
              <FormRow label="Options" htmlFor="project-field-options" required>
                <Textarea
                  id="project-field-options"
                  value={optionsText}
                  onChange={(event) => setOptionsText(event.target.value)}
                  rows={4}
                  placeholder="One option per line"
                />
              </FormRow>
            ) : null}
            <FormRow label="Description" htmlFor="project-field-description">
              <Textarea
                id="project-field-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
              />
            </FormRow>
            <FormRow label="Required" htmlFor="project-field-required">
              <input
                id="project-field-required"
                type="checkbox"
                className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                checked={required}
                onChange={(event) => setRequired(event.target.checked)}
              />
            </FormRow>
            <div className="flex justify-end">
              <Button
                type="submit"
                loading={pending}
                disabled={!label.trim() || (optionField && !optionsText.trim())}
              >
                Add
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Project fields</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-line divide-y">
            {fields.length === 0 ? (
              <p className="text-fg-muted text-small py-12 text-center">
                No Project custom fields yet.
              </p>
            ) : (
              fields.map((field) => (
                <div
                  key={field.id}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    {editingId === field.id ? (
                      <div className="space-y-3">
                        <FormRow
                          label="Label"
                          htmlFor={`project-field-edit-${field.id}`}
                          required
                        >
                          <Input
                            id={`project-field-edit-${field.id}`}
                            value={editLabel}
                            onChange={(event) =>
                              setEditLabel(event.target.value)
                            }
                          />
                        </FormRow>
                        <FormRow
                          label="Required"
                          htmlFor={`project-field-required-${field.id}`}
                        >
                          <input
                            id={`project-field-required-${field.id}`}
                            type="checkbox"
                            checked={editRequired}
                            onChange={(event) =>
                              setEditRequired(event.target.checked)
                            }
                          />
                        </FormRow>
                        <div className="flex gap-2">
                          <ActionButton
                            type="button"
                            size="sm"
                            busy={pending}
                            disabled={!editLabel.trim()}
                            onClick={() => saveEdit(field)}
                          >
                            Save
                          </ActionButton>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={pending}
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-fg text-small font-medium">
                          {field.label}
                        </p>
                        <p className="text-fg-muted mt-0.5 font-mono text-xs">
                          {field.key} · {field.fieldType}
                          {field.required ? ' · required' : ''}
                        </p>
                        {field.description ? (
                          <p className="text-fg-muted mt-1 text-xs">
                            {field.description}
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>
                  {editingId === field.id ? null : (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={() => startEdit(field)}
                      >
                        Edit
                      </Button>
                      <ActionButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        busy={pending}
                        onClick={() => remove(field.id)}
                      >
                        Remove
                      </ActionButton>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${fields.length} fields in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
