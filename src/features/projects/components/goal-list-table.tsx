'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'
import type { StatusTone } from '@/features/projects/status-tones'

export type GoalListRow = {
  id: string
  key: string
  name: string
  summary: string | null
  href: string
  projectName: string
  status: string
  owner: string | null
  team?: string | null
  targetDateLabel: string | null
}

function goalTone(status: string): StatusTone {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function goalLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export function GoalListTable({
  rows,
  foldProject,
  foldStatus,
  hasTarget,
}: {
  rows: GoalListRow[]
  foldProject: boolean
  foldStatus: boolean
  hasTarget: boolean
}) {
  const columns = useMemo<ColumnDef<GoalListRow, unknown>[]>(() => {
    const cols: ColumnDef<GoalListRow, unknown>[] = [
      {
        id: 'goal',
        accessorKey: 'name',
        enableSorting: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'whitespace-normal',
        } satisfies DataTableColumnMeta,
        header: 'Goal',
        cell: ({ row }) => {
          const goal = row.original
          return (
            <>
              <Link
                href={goal.href}
                className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {goal.name}
              </Link>
              {goal.summary ? (
                <div className="ds-cell-meta text-fg-muted line-clamp-1">
                  {goal.summary}
                </div>
              ) : (
                <div className="ds-cell-meta text-fg-muted font-mono">
                  {goal.key}
                </div>
              )}
            </>
          )
        },
      },
    ]

    if (!foldProject) {
      cols.push({
        id: 'project',
        accessorKey: 'projectName',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-body text-small max-w-44 truncate',
        } satisfies DataTableColumnMeta,
        header: 'Project',
      })
    }

    if (!foldStatus) {
      cols.push({
        id: 'status',
        accessorFn: (row) => goalLabel(row.status),
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => {
          const goal = row.original
          if (goal.status === 'open') {
            return (
              <span className="text-fg-muted text-small">
                {goalLabel(goal.status)}
              </span>
            )
          }
          return (
            <Badge tone={goalTone(goal.status)}>{goalLabel(goal.status)}</Badge>
          )
        },
      })
    }

    cols.push({
      id: 'owner',
      accessorFn: (row) => row.owner ?? '',
      enableSorting: false,
      meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
      header: 'Owner',
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          {row.original.owner ? (
            <span className="text-fg-body text-small">{row.original.owner}</span>
          ) : (
            <span className="text-fg-muted text-small">{row.original.team ? 'No individual owner' : 'Unassigned'}</span>
          )}
          {row.original.team ? <span className="text-fg-muted text-caption">{row.original.team}</span> : null}
        </div>
      ),
    })

    if (hasTarget) {
      cols.push({
        id: 'target',
        accessorFn: (row) => row.targetDateLabel ?? '',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-body text-small tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Target',
        cell: ({ row }) =>
          row.original.targetDateLabel ? (
            row.original.targetDateLabel
          ) : (
            <span className="text-fg-muted">—</span>
          ),
      })
    }

    return cols
  }, [foldProject, foldStatus, hasTarget])

  return (
    <DataTable
      columns={columns}
      data={rows}
      caption="Goals"
      getRowId={(row) => row.id}
      getRowHref={(row) => row.href}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No goals in this view</EmptyTitle>
            <EmptyDescription>
              Goals group issues into a shippable scope with a target date.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href="/goals/new"
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            >
              New goal
            </Link>
          </EmptyContent>
        </Empty>
      }
    />
  )
}
