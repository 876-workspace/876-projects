'use client'

import type { ChangeEvent } from 'react'

import { planKindLabel } from '../mappers.js'
import { NativeSelect } from '@/design-system/forms/native-select'
import { buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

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
  'goal-plan',
  'implementation',
] as const

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

export function PlanFilterBar({
  base,
  status,
  kind,
  goalId,
  limit,
  clearHref,
}: {
  base: string
  status: string
  kind: string
  goalId?: string
  limit?: string
  clearHref: string
}) {
  const filtered = status !== 'all' || kind !== 'all'
  return (
    <form action={base} className="flex flex-wrap items-center gap-2">
      {goalId ? <input type="hidden" name="goalId" value={goalId} /> : null}
      {limit ? <input type="hidden" name="limit" value={limit} /> : null}
      <NativeSelect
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
      </NativeSelect>
      <NativeSelect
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
      </NativeSelect>
      {filtered ? (
        <Link
          href={clearHref}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          Clear
        </Link>
      ) : null}
    </form>
  )
}
