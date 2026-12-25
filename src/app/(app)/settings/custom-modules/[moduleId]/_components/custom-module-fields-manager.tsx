'use client'

import type { CustomModuleField } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { customModuleFieldsClient } from '@/lib/client'
import { keyFromName } from '@/lib/custom-modules/module-access'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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
  const unsaved = useUnsavedChanges()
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
    unsaved.markClean()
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
        <Callout tone="negative" role="alert" label="Fields not saved">
          {error.message}
        </Callout>
      ) : null}
      {initial.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Fields</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-fg-muted text-small py-12 text-center">
              No fields yet. Add the first one below.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Fields</CardTitle>
          </CardHeader>
          <CardContent>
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
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onDelete(field.id)}
                      aria-label={`Delete field ${field.label}`}
                    >
                      Delete
                    </Button>
                  </li>
                ))}
            </ul>
          </CardContent>
          <CardFooter className="text-fg-muted text-caption border-t">
            {`${initial.length} fields in this view`}
          </CardFooter>
        </Card>
      )}
      <form
        {...unsaved.formProps}
        onSubmit={onCreate}
        className="flex max-w-2xl flex-col gap-5"
      >
        {unsaved.prompt}
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              New field
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormRow label="Label" htmlFor="module-field-label" required>
                <Input
                  id="module-field-label"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Severity"
                />
              </FormRow>
              <FormRow label="Key" htmlFor="module-field-key">
                <Input
                  id="module-field-key"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  placeholder={keyFromName(label) || 'severity'}
                />
              </FormRow>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormRow label="Type" htmlFor="module-field-type">
                <NativeSelect
                  id="module-field-type"
                  value={fieldType}
                  onChange={(event) => setFieldType(event.target.value)}
                >
                  {FIELD_TYPES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </NativeSelect>
              </FormRow>
              <FormRow label="Required" htmlFor="module-field-required">
                <input
                  id="module-field-required"
                  type="checkbox"
                  checked={required}
                  onChange={(event) => setRequired(event.target.checked)}
                  className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                />
              </FormRow>
            </div>
            {optionField ? (
              <FormRow
                label="Options"
                htmlFor="module-field-options"
                hint="One option per line."
              >
                <Textarea
                  id="module-field-options"
                  value={optionsText}
                  onChange={(event) => setOptionsText(event.target.value)}
                  rows={4}
                  placeholder={'Low\nHigh'}
                />
              </FormRow>
            ) : null}
            <div>
              <Button type="submit" loading={pending}>
                Add field
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  )
}
