'use client'

import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import { CompleteList } from '@/features/lists/complete-list'
import { NONE } from '@/features/lists/list-cells'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'
import type { CapacityRow } from '@/types/reporting'

import { formatMinutesAsHours } from '../capacity-input.js'

function editHref(capacityId: string): string {
  return `/settings/capacity/${encodeURIComponent(capacityId)}/edit`
}

const hoursOf = ({ minutesPerWeek }: CapacityRow) =>
  `${formatMinutesAsHours(minutesPerWeek)}h`

const COLUMNS = completeColumns<CapacityRow>([
  {
    id: 'member',
    label: 'Member',
    value: (row) => row.member,
    cell: (row) => <span className="text-fg font-medium">{row.member}</span>,
  },
  {
    id: 'hours',
    label: 'Hours per week',
    align: 'right',
    value: (row) => row.minutesPerWeek,
    cell: hoursOf,
  },
  {
    id: 'from',
    label: 'Effective from',
    value: (row) => row.effectiveFrom,
    cell: (row) => formatDay(row.effectiveFrom),
  },
  {
    id: 'to',
    label: 'Effective to',
    value: (row) => row.effectiveTo,
    cell: (row) =>
      row.effectiveTo === null ? NONE : formatDay(row.effectiveTo),
  },
  {
    id: 'actions',
    label: 'Actions',
    align: 'right',
    cell: (row) => (
      <Link
        className="focus-visible:outline-info text-caption rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        href={editHref(row.id)}
      >
        Edit
      </Link>
    ),
  },
])

const PHONE_ROW = {
  label: (row: CapacityRow) => `Edit ${row.member}`,
  primary: (row: CapacityRow) => row.member,
  amount: hoursOf,
  secondary: (row: CapacityRow) => [
    `From ${formatDay(row.effectiveFrom)}`,
    row.effectiveTo === null ? null : `to ${formatDay(row.effectiveTo)}`,
  ],
}

const HEADER = {
  title: <PageTitle>Capacity</PageTitle>,
  actions: [newAction('settings.capacity', '/settings/capacity/new', 'Add')],
}

const COPY = {
  section: 'Capacity',
  noun: 'records',
  empty: { title: 'No capacity recorded' },
  noResults: { title: 'No members match' },
  error: { title: 'Some capacity data could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search members…',
  text: (row: CapacityRow) => row.member,
}

const rowHref = ({ id }: CapacityRow) => editHref(id)

export function CapacityTable({
  rows,
  error,
}: {
  rows: CapacityRow[]
  error?: ListLoadError | null
}) {
  return (
    <CompleteList
      surface="page"
      resource="projects.capacity"
      copy={COPY}
      rows={rows}
      columns={COLUMNS}
      phoneRow={PHONE_ROW}
      href={rowHref}
      search={SEARCH}
      header={HEADER}
      error={error}
    />
  )
}
