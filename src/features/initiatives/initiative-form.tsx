'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Initiative } from '@876/projects/contracts'
import { request } from '@/lib/client/request'

import {
  PRECISION_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
} from './initiative-display'
import { dateInputToSeconds } from './initiative-input'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type PersonOption = { value: string; label: string }

/** Create an Initiative. Only the name is required. */
export function InitiativeForm({
  owners,
  teams,
  parents = [],
  defaultParentId = '',
}: {
  owners: readonly PersonOption[]
  teams: readonly PersonOption[]
  parents?: readonly PersonOption[]
  defaultParentId?: string
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form)
    const text = (key: string) => String(data.get(key) ?? '').trim()
    const optional = (key: string) => text(key) || null
    const body: Record<string, unknown> = {
      name: text('name'),
      summary: optional('summary'),
      description: optional('description'),
      status: text('status'),
      priority: text('priority'),
      ownerUserId: optional('ownerUserId'),
      leadTeamId: optional('leadTeamId'),
      parentInitiativeId: optional('parentInitiativeId'),
      startDate: dateInputToSeconds(text('startDate')),
      targetDate: dateInputToSeconds(text('targetDate')),
      startDatePrecision: text('startDatePrecision'),
      targetDatePrecision: text('targetDatePrecision'),
    }
    setPending(true)
    setError(null)
    const result = await request<Initiative>('/api/initiatives', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    setPending(false)
    if (result.error || !result.data)
      return setError(
        result.error?.message ?? 'The Initiative could not be created.'
      )
    unsaved.markClean()
    router.push(`/initiatives/${result.data.id}`)
  }

  const select = (
    id: string,
    label: string,
    options: ReadonlyArray<{ value: string; label: string }>,
    defaultValue = ''
  ) => (
    <FormRow htmlFor={id} label={label}>
      <NativeSelect id={id} name={id} defaultValue={defaultValue}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
    </FormRow>
  )

  const precision = Object.entries(PRECISION_LABEL).map(([value, label]) => ({
    value,
    label,
  }))

  return (
    <form
      {...unsaved.formProps}
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!pending && name.trim()) void submit(event.currentTarget)
      }}
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Initiative not created">
          {error}
        </Callout>
      ) : null}
      <FormRow htmlFor="name" label="Name" required>
        <Input
          id="name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          required
          autoFocus
        />
      </FormRow>
      <FormRow htmlFor="summary" label="Summary">
        <Input id="summary" name="summary" maxLength={500} />
      </FormRow>
      <FormRow htmlFor="description" label="Description">
        <Textarea id="description" name="description" rows={5} />
      </FormRow>
      {select(
        'status',
        'Status',
        Object.entries(STATUS_LABEL).map(([value, label]) => ({
          value,
          label,
        })),
        'planned'
      )}
      {select(
        'priority',
        'Priority',
        Object.entries(PRIORITY_LABEL).map(([value, label]) => ({
          value,
          label,
        })),
        'none'
      )}
      {select('ownerUserId', 'Owner', [
        { value: '', label: 'No owner' },
        ...owners,
      ])}
      {select('leadTeamId', 'Lead Team', [
        { value: '', label: 'No lead Team' },
        ...teams,
      ])}
      {select(
        'parentInitiativeId',
        'Parent Initiative',
        [{ value: '', label: 'Top level' }, ...parents],
        defaultParentId
      )}
      <FormRow htmlFor="startDate" label="Start date">
        <span className="flex flex-wrap gap-2">
          <Input id="startDate" name="startDate" type="date" />
          <NativeSelect
            aria-label="Start date precision"
            name="startDatePrecision"
            defaultValue="day"
          >
            {precision.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </span>
      </FormRow>
      <FormRow htmlFor="targetDate" label="Target date">
        <span className="flex flex-wrap gap-2">
          <Input id="targetDate" name="targetDate" type="date" />
          <NativeSelect
            aria-label="Target date precision"
            name="targetDatePrecision"
            defaultValue="day"
          >
            {precision.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </span>
      </FormRow>
      <div className="flex gap-2">
        <ActionButton type="submit" busy={pending} disabled={!name.trim()}>
          Create Initiative
        </ActionButton>
        <Link
          href={'/initiatives'}
          className={buttonVariants({ variant: 'secondary' })}
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}
