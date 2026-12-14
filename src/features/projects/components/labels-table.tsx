'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import type { Label } from '@876/projects/contracts'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'

import { groupLabels } from '../label-groups.js'
import { LabelDefinitionActions } from './label-definition-actions'
import { LabelGroupSelect } from './label-group-select.js'

type LabelRow = {
  label: Label
  indent: boolean
  childCount: number
}

/** Projects-owned label list: groups with their child labels. */
export function ProjectsLabelsTable({
  labels,
  canEdit = false,
  manageDefinitions = false,
  showArchived = false,
}: {
  labels: readonly Label[]
  canEdit?: boolean
  manageDefinitions?: boolean
  showArchived?: boolean
}) {
  const { rows, groupLabelRows } = useMemo(() => {
    const { ungrouped, groups } = groupLabels(labels)
    const flattened: LabelRow[] = [
      ...ungrouped.map((label) => ({ label, indent: false, childCount: 0 })),
      ...groups.flatMap(({ group, children }) => [
        { label: group, indent: false, childCount: children.length },
        ...children.map((child) => ({
          label: child,
          indent: true,
          childCount: 0,
        })),
      ]),
    ]
    return {
      rows: flattened,
      groupLabelRows: groups.map(({ group }) => group),
    }
  }, [labels])

  const columns = useMemo<ColumnDef<LabelRow, unknown>[]>(() => {
    const cols: ColumnDef<LabelRow, unknown>[] = [
      {
        id: 'label',
        accessorFn: (row) => row.label.name,
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Label',
        cell: ({ row }) => {
          const { label, indent, childCount } = row.original
          return (
            <span
              className={`text-fg text-small inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
                indent ? 'pl-4' : ''
              }`}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: label.color }}
                aria-hidden="true"
              />
              {label.name}
              {label.isGroup ? (
                <span className="text-fg-muted text-caption font-normal">
                  (group, {childCount} labels)
                </span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'color',
        accessorFn: (row) => row.label.color,
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-muted text-caption font-mono',
        } satisfies DataTableColumnMeta,
        header: 'Color',
      },
      {
        id: 'description',
        accessorFn: (row) => row.label.description ?? '',
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-fg-muted text-caption',
        } satisfies DataTableColumnMeta,
        header: 'Description',
        cell: ({ row }) => row.original.label.description || '—',
      },
    ]

    if (canEdit && !showArchived) {
      cols.push({
        id: 'group',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Group',
        cell: ({ row }) =>
          row.original.label.isGroup ? (
            <span className="max-md:hidden">—</span>
          ) : (
            <LabelGroupSelect
              label={row.original.label}
              groups={groupLabelRows}
            />
          ),
      })
    }

    cols.push({
      id: 'details',
      enableSorting: false,
      meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
      header: 'Details',
      cell: ({ row }) => (
        <Link
          className="text-accent-fg hover:underline"
          href={`/labels/${encodeURIComponent(row.original.label.id)}`}
          aria-label={`View ${row.original.label.name}`}
        >
          View
        </Link>
      ),
    })
    if (canEdit && manageDefinitions) {
      cols.push({
        id: 'actions',
        enableSorting: false,
        header: 'Manage',
        cell: ({ row }) => <LabelDefinitionActions key={row.original.label.updatedAt} label={row.original.label} />,
      })
    }
    return cols
  }, [canEdit, manageDefinitions, showArchived, groupLabelRows])

  return (
    <Card aria-label="Labels">
      <CardHeader>
        <CardDescription>
          Labels available to organize work. A group holds labels; an item
          carries at most one label of a group.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <DataTable
          columns={columns}
          data={rows}
          caption="Labels"
          getRowId={(row) => row.label.id}
          emptyState={
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{showArchived ? 'No archived labels' : 'No labels yet'}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          }
        />
      </CardContent>
      <CardFooter className="text-fg-muted text-caption">
        {`${labels.length} labels`}
      </CardFooter>
    </Card>
  )
}
