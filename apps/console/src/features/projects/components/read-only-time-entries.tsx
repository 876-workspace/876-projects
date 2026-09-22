'use client'

import Link from 'next/link'

import type { TimeEntry } from '@876/time'
import { TimeEntryTable } from '@876/time-ui/time-entry-table'

export type OperatorTimeEntryRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  operatorProjectName: string
  operatorIssueId: string | null
  operatorIssueTitle: string | null
  operatorBillable: boolean
}

/**
 * The operator time-entry table. No action handlers are passed, so the shared
 * `TimeEntryTable` renders no row controls; host billing columns slot in
 * through `extraColumns` and resolve through the row id lookup.
 */
export function ReadOnlyTimeEntries({
  entries,
  detailBaseHref,
  issuesBaseHref,
  emptyTitle,
}: {
  entries: readonly OperatorTimeEntryRow[]
  detailBaseHref: string
  issuesBaseHref: string
  emptyTitle: string
}) {
  if (entries.length === 0)
    return <p className="text-muted-foreground text-sm">{emptyTitle}</p>

  const byId = new Map(entries.map((entry) => [entry.id, entry]))

  return (
    <TimeEntryTable
      entries={entries}
      detailBaseHref={detailBaseHref}
      extraColumns={[
        {
          key: 'project',
          header: 'Project',
          cell: (row) => byId.get(row.id)?.operatorProjectName ?? '—',
        },
        {
          key: 'work-item',
          header: 'Work item',
          cell: (row) => {
            const operator = byId.get(row.id)
            if (!operator?.operatorIssueId) return '—'
            return (
              <Link
                href={`${issuesBaseHref}/${operator.operatorIssueId}`}
                className="hover:underline"
              >
                {operator.operatorIssueTitle ?? operator.operatorIssueId}
              </Link>
            )
          },
        },
        {
          key: 'note',
          header: 'Note',
          cell: (row) => byId.get(row.id)?.note ?? '—',
        },
        {
          key: 'billing',
          header: 'Billing',
          cell: (row) =>
            byId.get(row.id)?.operatorBillable ? 'Billable' : 'Non-billable',
        },
      ]}
    />
  )
}
