'use client'

import type { ProjectCustomField } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { projectCustomFieldsClient } from '@/lib/client'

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
        <ProjectsNotice
          title="Project fields not saved"
          description={error.message}
        />
      ) : null}

      <form onSubmit={submit} className="flex max-w-2xl min-w-0 flex-col gap-4">
        <ProjectsCard className="flex flex-col gap-4">
          <div>
            <ProjectsSectionHeading title="Add Project field" />
            <p className="text-fg-muted mt-1 text-xs">
              These fields apply to Projects only and do not appear on work
              items.
            </p>
          </div>
          <ProjectsFormRow label="Label" htmlFor="project-field-label" required>
            <ProjectsInput
              id="project-field-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Key" htmlFor="project-field-key">
            <ProjectsInput
              id="project-field-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={keyFromName(label) || 'auto-generated'}
            />
          </ProjectsFormRow>
          <ProjectsFormRow
            label="Field type"
            htmlFor="project-field-type"
            required
          >
            <ProjectsNativeSelect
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
            </ProjectsNativeSelect>
          </ProjectsFormRow>
          {optionField ? (
            <ProjectsFormRow
              label="Options"
              htmlFor="project-field-options"
              required
            >
              <ProjectsTextarea
                id="project-field-options"
                value={optionsText}
                onChange={(event) => setOptionsText(event.target.value)}
                rows={4}
                placeholder="One option per line"
              />
            </ProjectsFormRow>
          ) : null}
          <ProjectsFormRow
            label="Description"
            htmlFor="project-field-description"
          >
            <ProjectsTextarea
              id="project-field-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
            />
          </ProjectsFormRow>
          <ProjectsFormRow label="Required" htmlFor="project-field-required">
            <input
              id="project-field-required"
              type="checkbox"
              className="border-line-strong accent-primary size-4 cursor-pointer rounded"
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
            />
          </ProjectsFormRow>
          <div className="flex justify-end">
            <ProjectsButton
              type="submit"
              disabled={
                !label.trim() || pending || (optionField && !optionsText.trim())
              }
            >
              {pending ? 'Saving…' : 'Add'}
            </ProjectsButton>
          </div>
        </ProjectsCard>
      </form>

      <ProjectsTableCard
        title="Project fields"
        footer={`${fields.length} fields in this view`}
      >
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
                      <ProjectsFormRow
                        label="Label"
                        htmlFor={`project-field-edit-${field.id}`}
                        required
                      >
                        <ProjectsInput
                          id={`project-field-edit-${field.id}`}
                          value={editLabel}
                          onChange={(event) => setEditLabel(event.target.value)}
                        />
                      </ProjectsFormRow>
                      <ProjectsFormRow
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
                      </ProjectsFormRow>
                      <div className="flex gap-2">
                        <ProjectsButton
                          type="button"
                          size="sm"
                          disabled={!editLabel.trim() || pending}
                          onClick={() => saveEdit(field)}
                        >
                          Save
                        </ProjectsButton>
                        <ProjectsButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pending}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </ProjectsButton>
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
                    <ProjectsButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={() => startEdit(field)}
                    >
                      Edit
                    </ProjectsButton>
                    <ProjectsButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={pending}
                      onClick={() => remove(field.id)}
                    >
                      Remove
                    </ProjectsButton>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </ProjectsTableCard>
    </div>
  )
}
