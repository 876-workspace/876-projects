'use client'

import type { ReactNode } from 'react'

import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import { heldRows } from '@/design-system/adaptive/resource-list/held-rows'
import { ResourceList } from '@/design-system/adaptive/resource-list/resource-list'
import type { ResourceListCopy } from '@/design-system/adaptive/resource-list/types'
import type { CycleStatus } from '@/types/planning'

import type { CycleListRow } from './cycle-list-table'

const STATUS_LABEL: Record<CycleStatus, string> = {
  active: 'Active',
  upcoming: 'Upcoming',
  completed: 'Completed',
}

const COPY: ResourceListCopy = {
  section: 'Cycles',
  noun: 'cycles',
  empty: {
    title: 'No cycles yet',
    description: 'Cycles you plan show here.',
    action: { label: 'New cycle', href: '/cycles/new' },
  },
}

/** A cycle on a phone: the name, then status, project, dates and progress. */
export const CYCLE_PHONE_ROW: PhoneRowDefinition<CycleListRow> = {
  key: (row) => row.id,
  href: (row) => row.href,
  label: (row) => `View cycle ${row.name}`,
  primary: (row) => row.name,
  secondary: (row) => [
    STATUS_LABEL[row.status],
    row.projectName,
    row.dateRange,
    row.progressLabel,
  ],
  chevron: true,
}

/**
 * The cycles list (Console D12): the table on medium and expanded, phone rows
 * on compact. Every cycle is loaded on the server, so the phone list has one
 * page.
 */
export function CycleList({
  rows,
  resetKey,
  desktop,
}: {
  rows: readonly CycleListRow[]
  resetKey: string
  desktop: ReactNode
}) {
  return (
    <ResourceList.Root resource="projects.cycles" copy={COPY}>
      <ResourceList.Body
        desktop={desktop}
        phoneRow={CYCLE_PHONE_ROW}
        load={heldRows(rows)}
        // The held rows change after a refresh; a new key reloads them.
        resetKey={`${resetKey}|${rows.map((row) => row.id).join(',')}`}
      />
    </ResourceList.Root>
  )
}
