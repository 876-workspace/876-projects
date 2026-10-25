'use client'

import type { CustomModuleField } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModuleFieldsClient } from '@/lib/client'
import { keyFromName } from '@/lib/custom-modules/module-access'

const FIELD_TYPES = [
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
] as const

function parseOptions(value: string): { key: string; label: string }[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((label) => ({ key: keyFromName(label), label }))
}

export function CustomModuleFieldsManager({
  moduleId,
  initial,
}: {
  moduleId: string
  initial: readonly CustomModuleField[]
}) {
  const router = useRouter()
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  const [fieldType, setFieldType] = useState<string>('text')
  const [optionsText, setOptionsText] = useState('')
  const [required, setRequired] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const optionField = fieldType === 'select' || fieldType === 'multi-select'

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const resolvedKey = keyFromName(key || label)
    if (!label.trim() || !resolvedKey) return
    const options = optionField ? parseOptions(optionsText) : []

    setPending(true)
    setError(null)
    const result = await customModuleFieldsClient.create(moduleId, {
      key: resolvedKey,
      label: label.trim(),
      fieldType,
      ...(optionField ? { options } : {}),
      required,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/custom-module-field-save-failed',
          message: 'The field could not be created.',
        }
      )
      return
    }

    setLabel('')
    setKey('')
    setOptionsText('')
    setRequired(false)
    router.refresh()
  }

  async function onDelete(fieldId: string) {
    setError(null)
    const result = await customModuleFieldsClient.remove(moduleId, fieldId)
    if (result.error) {
      setError(result.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <ProjectsNotice title="Fields not saved" description={error.message} />
      ) : null}
      {initial.length === 0 ? (
        <ProjectsTableCard title="Fields">
          <p className="text-fg-muted text-small py-12 text-center">
            No fields yet. Add the first one below.
          </p>
        </ProjectsTableCard>
      ) : (
        <ProjectsTableCard
          title="Fields"
          footer={`${initial.length} fields in this view`}
        >
          <ul className="divide-line divide-y">
            {[...initial]
              .sort((a, b) => a.position - b.position)
              .map((field) => (
                <li
                  key={field.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-fg text-small truncate font-medium">
                      {field.label}
                    </p>
                    <p className="text-fg-muted truncate font-mono text-xs">
                      {field.key} · {field.fieldType}
                      {field.required ? ' · required' : ''}
                    </p>
                  </div>
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onDelete(field.id)}
                    aria-label={`Delete field ${field.label}`}
                  >
                    Delete
                  </ProjectsButton>
                </li>
              ))}
          </ul>
        </ProjectsTableCard>
      )}
      <form onSubmit={onCreate} className="flex max-w-2xl flex-col gap-5">
        <ProjectsCard>
          <ProjectsSectionHeading title="New field" />
          <div className="grid gap-5 sm:grid-cols-2">
            <ProjectsFormRow
              label="Label"
              htmlFor="module-field-label"
              required
            >
              <ProjectsInput
                id="module-field-label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Severity"
              />
            </ProjectsFormRow>
            <ProjectsFormRow label="Key" htmlFor="module-field-key">
              <ProjectsInput
                id="module-field-key"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder={keyFromName(label) || 'severity'}
              />
            </ProjectsFormRow>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <ProjectsFormRow label="Type" htmlFor="module-field-type">
              <ProjectsNativeSelect
                id="module-field-type"
                value={fieldType}
                onChange={(event) => setFieldType(event.target.value)}
              >
                {FIELD_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </ProjectsNativeSelect>
            </ProjectsFormRow>
            <ProjectsFormRow label="Required" htmlFor="module-field-required">
              <input
                id="module-field-required"
                type="checkbox"
                checked={required}
                onChange={(event) => setRequired(event.target.checked)}
                className="border-line-strong accent-primary size-4 cursor-pointer rounded"
              />
            </ProjectsFormRow>
          </div>
          {optionField ? (
            <ProjectsFormRow
              label="Options"
              htmlFor="module-field-options"
              hint="One option per line."
            >
              <ProjectsTextarea
                id="module-field-options"
                value={optionsText}
                onChange={(event) => setOptionsText(event.target.value)}
                rows={4}
                placeholder={'Low\nHigh'}
              />
            </ProjectsFormRow>
          ) : null}
          <div>
            <ProjectsButton type="submit" disabled={pending}>
              {pending ? 'Adding…' : 'Add field'}
            </ProjectsButton>
          </div>
        </ProjectsCard>
      </form>
    </div>
  )
}
