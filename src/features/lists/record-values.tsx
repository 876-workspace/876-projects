'use client'

import type { ReactNode } from 'react'
import type { CustomRecordListRow } from '@876/projects/contracts'
import { moduleFieldChoices, type ModuleViewsSource } from '@876/projects/views'

import { ProjectsRecordStatusBadge } from '@/features/projects/components/record-status-badge'
import { personLabel } from '@/lib/people/display'

import type { ListedModule } from './load-module'
import type { ListRowContext } from './list-types'

export type ModuleField = ModuleViewsSource['fields'][number]

/** A date field's day, `YYYY-MM-DD`, or null when it holds no real day. */
export function recordDay(value: unknown): string | null {
  const date =
    typeof value === 'number'
      ? new Date(value * 1000)
      : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00Z`)
        : null
  if (!date || Number.isNaN(date.getTime())) return null
  const day = date.toISOString().slice(0, 10)
  // 30 February would read as a day in March.
  return typeof value === 'string' && day !== value ? null : day
}

const dayLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})
export const formatRecordDay = (day: string) =>
  dayLabel.format(new Date(`${day}T00:00:00Z`))

/** One field of a record in words, or null when it is empty. */
export function recordValue(
  { key, fieldType, options }: ModuleField,
  { fields }: CustomRecordListRow,
  people: ListRowContext['people']
): string | null {
  const value = Object.hasOwn(fields, key) ? fields[key] : null
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (fieldType === 'user' && typeof value === 'string')
    return personLabel(people, value, '')
  if (fieldType === 'date') {
    const day = recordDay(value)
    return day ? formatRecordDay(day) : String(value)
  }
  const choices = moduleFieldChoices(options)
  const named = (item: unknown) =>
    (choices && Object.hasOwn(choices, String(item))
      ? choices[String(item)]
      : null) ?? String(item)
  if (Array.isArray(value))
    return value.length > 0 ? value.map(named).join(', ') : null
  return named(value)
}

export const RecordStatus = ({
  statusKey,
  statuses,
}: {
  statusKey: string
  statuses: ListedModule['statuses']
}): ReactNode => {
  const status = statuses.find(({ key }) => key === statusKey)
  return (
    <ProjectsRecordStatusBadge
      statusKey={statusKey}
      label={status?.label ?? 'Other status'}
      category={status?.category}
    />
  )
}
