'use client'

import { useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'

import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import { Card } from '@/design-system/data/card'
import { DataTable } from '@/design-system/data/data-table'
import {
  viewTableProps,
  type ViewTableColumn,
} from '@/design-system/data/table-view'
import {
  ResourceViewHeading,
  ResourceViewProvider,
  ResourceViewSubbar,
} from '@/design-system/views'

import { useFixtureView } from './fixture-view'

type DemoIssue = {
  id: string
  title: string
  status: string
  priority: string
  assignee: string
  project: string
  dueDate: string
  estimate: number
  labels: string
  parent: string
  progress: string
  updated: string
}

const STATUSES = ['Todo', 'In progress', 'In review']
const PRIORITIES = ['urgent', 'high', 'medium', 'low']
const PEOPLE = ['Rhea Grant', 'Kemar Bailey', 'Tanya Morrison']

const ISSUES: DemoIssue[] = Array.from({ length: 18 }, (_, index) => ({
  id: `DEL-${1001 + index}`,
  title:
    index % 4 === 0
      ? 'Move the Kingston warehouse checklist onto the shared delivery board before the January count'
      : `Delivery issue ${index + 1}`,
  status: STATUSES[index % 3]!,
  priority: PRIORITIES[index % 4]!,
  assignee: PEOPLE[index % 3]!,
  project: `Project ${(index % 5) + 1}`,
  dueDate: `Jan ${(index % 28) + 1}`,
  estimate: (index % 5) + 1,
  labels: index % 2 ? 'Bug' : 'Documentation, Warehouse, Kingston',
  parent: index % 3 ? '' : 'DEL-1000',
  progress: `${index % 4} of 4`,
  updated: `Dec ${(index % 24) + 1}`,
}))

const COLUMNS: Record<string, ViewTableColumn<DemoIssue>> = {
  identifier: {
    cell: (row) => (
      <a href="#record">
        {row.id} {row.title}
      </a>
    ),
  },
  status: { cell: (row) => row.status },
  priority: { cell: (row) => row.priority },
  assignee: { cell: (row) => row.assignee },
  project: { cell: (row) => row.project },
  dueDate: { cell: (row) => row.dueDate },
  estimate: { cell: (row) => row.estimate },
  labels: { cell: (row) => row.labels },
  parent: { cell: (row) => row.parent || '—' },
  subIssueProgress: { cell: (row) => row.progress },
  updated: { cell: (row) => row.updated },
}

const PHONE_ROW: PhoneRowDefinition<DemoIssue> = {
  key: (row) => row.id,
  href: () => '#record',
  label: (row) => `Open ${row.id}`,
  primary: (row) => row.title,
  secondary: (row) => [row.id, row.project],
  meta: (row) => row.status,
}

const valueOf = (row: DemoIssue, field: string) =>
  ({ status: row.status, priority: row.priority })[field] ?? row.project

/** Counts of the whole list, more than the page shows, as a server's are. */
const groupCounts = (field: string) =>
  [...new Set(ISSUES.map((row) => valueOf(row, field)))].map((value) => ({
    value,
    count: ISSUES.filter((row) => valueOf(row, field) === value).length * 3,
  }))

/**
 * The record table on fixture rows, with every control: column menus, resize,
 * drag, pins, settings, groups, selection and bulk actions. The section sorts
 * its rows itself where a list asks the server.
 */
export function TableDemo() {
  const view = useFixtureView({ groupCounts })
  const query = useSearchParams().toString()
  const rows = useMemo(() => {
    const [sort] = view.activeSort
    if (!sort) return ISSUES
    const step = sort.direction === 'asc' ? 1 : -1
    return [...ISSUES].sort(
      (a, b) =>
        step * valueOf(a, sort.field).localeCompare(valueOf(b, sort.field))
    )
  }, [view.activeSort])
  return (
    <ResourceViewProvider view={view}>
      <ResourceViewHeading label="Issues" />
      <ResourceViewSubbar />
      <Card className="px-card">
        <DataTable
          {...viewTableProps(view, COLUMNS, {
            rows,
            groupValue: valueOf,
            onExport: () => toast('Exported'),
          })}
          data={rows}
          caption="Issues"
          phoneRow={PHONE_ROW}
          selectionKey={query}
          bulkActions={[
            {
              id: 'assign',
              label: 'Assign to me',
              onSelect: (selected, clear) => {
                toast(`Assigned ${selected.length}`)
                clear()
              },
            },
            {
              id: 'archive',
              label: 'Archive',
              destructive: true,
              onSelect: (_selected, clear) => clear(),
            },
          ]}
        />
      </Card>
    </ResourceViewProvider>
  )
}
