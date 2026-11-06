'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Initiative } from '@876/projects/contracts'

import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { request } from '@/lib/client/request'

import {
  PRECISION_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
} from './initiative-display'
import { dateInputToSeconds } from './initiative-input'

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
    router.push(`/initiatives/${result.data.id}`)
  }

  const select = (
    id: string,
    label: string,
    options: ReadonlyArray<{ value: string; label: string }>,
    defaultValue = ''
  ) => (
    <ProjectsFormRow htmlFor={id} label={label}>
      <ProjectsNativeSelect id={id} name={id} defaultValue={defaultValue}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </ProjectsNativeSelect>
    </ProjectsFormRow>
  )

  const precision = Object.entries(PRECISION_LABEL).map(([value, label]) => ({
    value,
    label,
  }))

  return (
    <form
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!pending && name.trim()) void submit(event.currentTarget)
      }}
    >
      {error ? (
        <ProjectsNotice title="Initiative not created" description={error} />
      ) : null}
      <ProjectsFormRow htmlFor="name" label="Name" required>
        <ProjectsInput
          id="name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          required
          autoFocus
        />
      </ProjectsFormRow>
      <ProjectsFormRow htmlFor="summary" label="Summary">
        <ProjectsInput id="summary" name="summary" maxLength={500} />
      </ProjectsFormRow>
      <ProjectsFormRow htmlFor="description" label="Description">
        <ProjectsTextarea id="description" name="description" rows={5} />
      </ProjectsFormRow>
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
      <ProjectsFormRow htmlFor="startDate" label="Start date">
        <span className="flex flex-wrap gap-2">
          <ProjectsInput id="startDate" name="startDate" type="date" />
          <ProjectsNativeSelect
            aria-label="Start date precision"
            name="startDatePrecision"
            defaultValue="day"
          >
            {precision.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        </span>
      </ProjectsFormRow>
      <ProjectsFormRow htmlFor="targetDate" label="Target date">
        <span className="flex flex-wrap gap-2">
          <ProjectsInput id="targetDate" name="targetDate" type="date" />
          <ProjectsNativeSelect
            aria-label="Target date precision"
            name="targetDatePrecision"
            defaultValue="day"
          >
            {precision.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        </span>
      </ProjectsFormRow>
      <div className="flex gap-2">
        <ProjectsButton type="submit" disabled={pending || !name.trim()}>
          Create Initiative
        </ProjectsButton>
        <ProjectsButton href="/initiatives" variant="secondary">
          Cancel
        </ProjectsButton>
      </div>
    </form>
  )
}
