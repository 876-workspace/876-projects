'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'

export type ReportLibraryRow = {
  id: string
  title: string
  href: string
  issueIdentifier: string
  runId: string
  runNumber: number
  projectKey: string
  summary: string
  kind: string
  status: string
  result: string | null
  agentLabel: string
  submittedLabel: string
  submittedIso: string
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export function ReportLibraryTable({
  rows,
  foldKind,
}: {
  rows: ReportLibraryRow[]
  foldKind: boolean
}) {
  const router = useRouter()

  const columns = useMemo<ColumnDef<ReportLibraryRow, unknown>[]>(() => {
    const cols: ColumnDef<ReportLibraryRow, unknown>[] = [
      {
        id: 'report',
        accessorKey: 'title',
        enableSorting: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'whitespace-normal',
        } satisfies DataTableColumnMeta,
        header: 'Report',
        cell: ({ row }) => {
          const report = row.original
          return (
            <>
              <Link
                className={`${linkClass} text-fg text-body font-medium no-underline hover:underline`}
                href={report.href}
                onClick={(event) => event.stopPropagation()}
              >
                {report.title}
              </Link>
              <p className="text-fg-muted text-caption mt-1">
                <Link
                  className={linkClass}
                  href={`/issues/${report.issueIdentifier}`}
                  onClick={(event) => event.stopPropagation()}
                >
                  {report.issueIdentifier}
                </Link>{' '}
                ·{' '}
                <Link
                  className={linkClass}
                  href={`/runs/${report.runId}`}
                  onClick={(event) => event.stopPropagation()}
                >
                  {report.runNumber > 1 ? `Attempt ${report.runNumber}` : 'Run'}
                </Link>{' '}
                · {report.projectKey}
              </p>
              <p className="text-fg-muted text-caption mt-1 max-w-prose truncate">
                {report.summary}
              </p>
            </>
          )
        },
      },
    ]

    if (!foldKind) {
      cols.push({
        id: 'kind',
        accessorKey: 'kind',
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          cellClassName: 'text-fg-muted text-small capitalize',
        } satisfies DataTableColumnMeta,
        header: 'Kind',
      })
    }

    cols.push(
      {
        id: 'status',
        accessorKey: 'status',
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => {
          const report = row.original
          const isResultException = report.result === 'partial'
          if (report.status === 'final' || isResultException) {
            return (
              <span className="text-fg-muted text-small capitalize">
                {report.status}
              </span>
            )
          }
          return (
            <Badge tone={report.status === 'partial' ? 'warning' : 'neutral'}>
              {report.status}
            </Badge>
          )
        },
      },
      {
        id: 'result',
        accessorFn: (row) => row.result ?? '',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Result',
        cell: ({ row }) => {
          const report = row.original
          if (report.result === 'partial') {
            return <Badge tone="warning">{report.result}</Badge>
          }
          return (
            <span className="text-fg-muted text-small">
              {report.result ?? '—'}
            </span>
          )
        },
      },
      {
        id: 'agent',
        accessorKey: 'agentLabel',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-muted text-small',
        } satisfies DataTableColumnMeta,
        header: 'Agent',
      },
      {
        id: 'submitted',
        accessorKey: 'submittedLabel',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-muted tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Submitted',
        cell: ({ row }) => (
          <span title={row.original.submittedIso}>
            {row.original.submittedLabel}
          </span>
        ),
      }
    )

    return cols
  }, [foldKind])

  return (
    <DataTable
      columns={columns}
      data={rows}
      caption="Run reports"
      getRowId={(row) => row.id}
      onRowClick={(row) => router.push(row.href)}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No reports match these filters</EmptyTitle>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
