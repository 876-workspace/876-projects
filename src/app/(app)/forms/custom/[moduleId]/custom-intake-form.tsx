'use client'

import { useRef, useState, type FormEvent } from 'react'
import {
  customModuleFormSubmissionSchema,
  type CustomModuleField,
  type CustomModuleForm,
  type CustomModuleFormSubmission,
} from '@876/projects/contracts'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function optionsFor(field: CustomModuleField) {
  if (!Array.isArray(field.options)) return []
  return field.options.flatMap((option: unknown) =>
    option &&
    typeof option === 'object' &&
    'key' in option &&
    'label' in option &&
    typeof option.key === 'string' &&
    typeof option.label === 'string'
      ? [{ key: option.key, label: option.label }]
      : []
  )
}

export function readIntakeField(
  field: CustomModuleField,
  data: FormData
): CustomModuleFormSubmission['fields'][number]['value'] {
  const values = data.getAll(`property:${field.key}`).map(String)
  if (field.fieldType === 'multi-select') return values
  const value = values[0]?.trim()
  if (!value) return null
  if (field.fieldType === 'number') return Number(value)
  if (field.fieldType === 'boolean') return value === 'true'
  if (field.fieldType === 'date')
    return Math.floor(Date.parse(`${value}T00:00:00Z`) / 1000)
  return value
}

function IntakeField({ field }: { field: CustomModuleField }) {
  const id = `intake-${field.id}`
  const name = `property:${field.key}`
  const opts = optionsFor(field)
  let control
  switch (field.fieldType) {
    case 'textarea':
      control = (
        <Textarea
          id={id}
          name={name}
          required={field.required}
          maxLength={10000}
        />
      )
      break
    case 'select':
    case 'boolean':
      control = (
        <NativeSelect
          id={id}
          name={name}
          defaultValue=""
          required={field.required}
        >
          <option value="">Select an answer</option>
          {(field.fieldType === 'boolean'
            ? [
                { key: 'true', label: 'Yes' },
                { key: 'false', label: 'No' },
              ]
            : opts
          ).map(({ key, label }) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </NativeSelect>
      )
      break
    case 'multi-select':
      return (
        <fieldset className="space-y-1">
          <legend>
            {field.label}
            {field.required ? ' (required)' : ''}
          </legend>
          {opts.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2">
              <input type="checkbox" name={name} value={key} /> {label}
            </label>
          ))}
        </fieldset>
      )
    default:
      control = (
        <Input
          id={id}
          name={name}
          required={field.required}
          maxLength={10000}
          type={
            field.fieldType === 'date' ||
            field.fieldType === 'number' ||
            field.fieldType === 'url'
              ? field.fieldType
              : 'text'
          }
          step={field.fieldType === 'number' ? 1 : undefined}
          inputMode={field.fieldType === 'decimal' ? 'decimal' : undefined}
        />
      )
  }
  return (
    <FormRow
      label={`${field.label}${field.required ? ' (required)' : ''}`}
      htmlFor={id}
    >
      {control}
    </FormRow>
  )
}

export function CustomIntakeForm({ intake }: { intake: CustomModuleForm }) {
  const unsaved = useUnsavedChanges()
  const { moduleId, form, fields } = intake
  const busy = useRef(false)
  const nonce = useRef<string | null>(null)
  const [pending, setPending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    setError('')
    const data = new FormData(event.currentTarget)
    const entries = fields.map((field) => ({
      key: field.key,
      value: readIntakeField(field, data),
    }))
    const empty = fields.find((field, index) => {
      const value = entries[index]?.value
      return (
        field.required &&
        (value === null || (Array.isArray(value) && value.length === 0))
      )
    })
    if (empty) {
      setError(`Enter a value for ${empty.label}.`)
      return
    }
    const payload = customModuleFormSubmissionSchema.safeParse({
      nonce: (nonce.current ??= crypto.randomUUID()),
      revision: form.revision,
      title: String(data.get('title') ?? ''),
      fields: entries,
    })
    if (!payload.success) {
      setError('Review your answers before submitting.')
      return
    }
    busy.current = true
    setPending(true)
    try {
      const result = await request<{ recordId: string }>(
        `/api/custom-modules/${encodeURIComponent(moduleId)}/intake-form`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload.data),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ??
            'The response could not be saved. Retry without editing your answers.'
        )
        return
      }
      unsaved.markClean()
      setSubmitted(true)
    } catch {
      setError(
        'The response could not be confirmed. Retry without editing your answers.'
      )
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  if (submitted)
    return (
      <div className="space-y-4">
        <p role="status">Response submitted.</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            nonce.current = null
            setSubmitted(false)
          }}
        >
          Submit another response
        </Button>
      </div>
    )
  return (
    <form
      {...unsaved.formProps}
      onSubmit={submit}
      aria-label={form.heading}
      className="max-w-xl space-y-4"
    >
      {unsaved.prompt}
      <FormRow label="Record title (required)" htmlFor="intake-record-title">
        <Input id="intake-record-title" name="title" required maxLength={300} />
      </FormRow>
      {fields.map((field) => (
        <IntakeField key={field.id} field={field} />
      ))}
      {error && <p role="alert">{error}</p>}
      <Button type="submit" loading={pending}>
        Submit response
      </Button>
    </form>
  )
}
