'use client'

import { useMemo } from 'react'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import { DevelopCapture } from './develop-capture.js'

export type CaptureRow = {
  id: string
  title: string
  body: string | null
  status: string
  projectId: string | null
}

function captureTone(status: string): StatusTone {
  if (status === 'promoted') return 'positive'
  if (status === 'discarded') return 'neutral'
  return 'info'
}

export function CapturesTable({
  captures,
  options,
  foldStatus,
  canEdit,
}: {
  captures: CaptureRow[]
  options: { id: string; name: string }[]
  foldStatus: boolean
  canEdit: boolean
}) {
  const columns = useMemo<ColumnDef<CaptureRow, unknown>[]>(() => {
    const cols: ColumnDef<CaptureRow, unknown>[] = [
      {
        id: 'idea',
        accessorKey: 'title',
        enableSorting: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'whitespace-normal',
        } satisfies DataTableColumnMeta,
        header: 'Idea',
        cell: ({ row }) => {
          const capture = row.original
          return (
            <>
              <span className="text-fg text-body block font-medium">
                {capture.title}
              </span>
              {canEdit && capture.status === 'inbox' ? (
                <DevelopCapture
                  captureId={capture.id}
                  projectId={capture.projectId}
                  projects={options}
                />
              ) : null}
            </>
          )
        },
      },
    ]

    if (!foldStatus) {
      cols.push({
        id: 'status',
        accessorKey: 'status',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => (
          <Badge variant="dot" tone={captureTone(row.original.status)}>
            {row.original.status}
          </Badge>
        ),
      })
    }

    cols.push({
      id: 'hint',
      accessorFn: (row) => row.projectId ?? '',
      enableSorting: false,
      meta: {
        mobile: 'meta',
        cellClassName: 'text-fg-muted text-caption font-mono',
      } satisfies DataTableColumnMeta,
      header: 'Project hint',
      cell: ({ row }) => row.original.projectId ?? '—',
    })

    return cols
  }, [canEdit, foldStatus, options])

  return (
    <DataTable
      columns={columns}
      data={captures}
      caption="Inbox captures"
      getRowId={(capture) => capture.id}
      emptyState={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No captures</EmptyTitle>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
