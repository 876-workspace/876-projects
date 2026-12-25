'use client'

import type { ComponentProps, ReactNode } from 'react'

import { Checkbox } from '@/design-system/forms/checkbox'
import { Input } from '@/design-system/forms/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { createListViewApi } from '@/lib/client/list-views'
import type { EngagementListRow } from '@876/projects/contracts'
import type { ViewRecordKind } from '@876/projects/views'

import { FormField } from './form-field'
import { RecordPicker, type PickedRecord } from './record-picker'
import type { ListPage } from './list-types'

/*
 * The controls of the forms over a list, each with its label. `name` is the
 * field the form reads and, with `form-`, the control's ID.
 */

type FieldProps = { name: string; label: string; required?: boolean }

export function TextField({
  name,
  label,
  required = false,
  ...input
}: FieldProps & Omit<ComponentProps<typeof Input>, 'name' | 'id'>) {
  const id = `form-${name}`
  return (
    <FormField label={label} htmlFor={id} required={required}>
      <Input id={id} name={name} required={required} {...input} />
    </FormField>
  )
}

export function LongTextField({
  name,
  label,
  required = false,
}: FieldProps): ReactNode {
  const id = `form-${name}`
  return (
    <FormField label={label} htmlFor={id} required={required}>
      <Textarea id={id} name={name} required={required} rows={3} />
    </FormField>
  )
}

export function ChoiceField({
  name,
  label,
  options,
  defaultValue,
  onChange,
}: Omit<FieldProps, 'required'> & {
  options: readonly { value: string; label: string }[]
  defaultValue?: string
  onChange?: (value: string) => void
}) {
  const id = `form-${name}`
  return (
    <FormField label={label} htmlFor={id} required>
      <NativeSelect
        id={id}
        name={name}
        className="w-full"
        defaultValue={defaultValue}
        onChange={(event) => onChange?.(event.target.value)}
      >
        {options.map(({ value, label: text }) => (
          <NativeSelectOption key={value} value={value}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </FormField>
  )
}

export function CheckField({
  name,
  label,
  defaultChecked,
}: Omit<FieldProps, 'required'> & { defaultChecked?: boolean }) {
  const id = `form-${name}`
  return (
    <label htmlFor={id} className="flex items-center gap-2">
      <Checkbox id={id} name={name} defaultChecked={defaultChecked} />
      {label}
    </label>
  )
}

export function RecordField({
  name,
  label,
  required = false,
  record,
  defaultValue,
}: FieldProps & {
  record: ViewRecordKind
  defaultValue?: PickedRecord | null
}) {
  const id = `form-${name}`
  return (
    <FormField label={label} htmlFor={id} required={required}>
      <RecordPicker
        id={id}
        name={name}
        label={label}
        record={record}
        defaultValue={defaultValue}
      />
    </FormField>
  )
}

const engagements = createListViewApi('projects.engagements')

async function searchEngagements({
  q,
  cursor,
}: {
  q?: string
  cursor?: string
}) {
  const page = await engagements.list<ListPage<EngagementListRow>>({
    view: 'system:all',
    q,
    startingAfter: cursor,
    limit: 50,
  })
  return page.error
    ? null
    : {
        options: page.data.data.map(({ id, key, name }) => ({
          value: id,
          label: `${key} ${name}`,
        })),
        nextCursor: page.data.has_more
          ? (page.data.data.at(-1)?.id ?? null)
          : null,
      }
}

export function EngagementField({ required }: { required?: boolean }) {
  return (
    <FormField
      label="Engagement"
      htmlFor="form-engagementId"
      required={required}
    >
      <RecordPicker
        id="form-engagementId"
        name="engagementId"
        label="Engagement"
        record={searchEngagements}
      />
    </FormField>
  )
}
