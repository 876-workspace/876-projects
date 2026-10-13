'use client'

import type { ChangeEvent } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

import { planKindLabel } from '../mappers'

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Drafts' },
  { value: 'completed', label: 'Completed' },
  { value: 'superseded', label: 'Superseded' },
] as const

const KIND_VALUES = [
  'exploration',
  'project',
  'milestone-plan',
  'implementation',
] as const

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

export function PlanFilterBar({
  base,
  status,
  kind,
  milestoneId,
  limit,
  clearHref,
}: {
  base: string
  status: string
  kind: string
  milestoneId?: string
  limit?: string
  clearHref: string
}) {
  const filtered = status !== 'all' || kind !== 'all'
  return (
    <form action={base} className="flex flex-wrap items-center gap-2">
      {milestoneId ? (
        <input type="hidden" name="milestoneId" value={milestoneId} />
      ) : null}
      {limit ? <input type="hidden" name="limit" value={limit} /> : null}
      <ProjectsNativeSelect
        name="status"
        defaultValue={status}
        onChange={submitOnChange}
        className="w-36"
        aria-label="Status"
      >
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </ProjectsNativeSelect>
      <ProjectsNativeSelect
        name="kind"
        defaultValue={kind}
        onChange={submitOnChange}
        className="w-40"
        aria-label="Kind"
      >
        <option value="all">All kinds</option>
        {KIND_VALUES.map((value) => (
          <option key={value} value={value}>
            {planKindLabel(value)}
          </option>
        ))}
      </ProjectsNativeSelect>
      {filtered ? (
        <ProjectsButton variant="ghost" size="sm" href={clearHref}>
          Clear
        </ProjectsButton>
      ) : null}
    </form>
  )
}
