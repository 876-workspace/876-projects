'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import type { EngagementDto } from '@876/projects/customers'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { customerDetailHref, engagementDetailHref } from '../data/hrefs.js'
import { formatEngagementType, formatUnixDay } from './constants.js'
import { EngagementStatusBadge } from './shared.js'

export function EngagementsListTable({
  engagements,
}: {
  engagements: readonly EngagementDto[]
}) {
  const router = useRouter()

  const columns = useMemo<ColumnDef<EngagementDto, unknown>[]>(
    () => [
      {
        id: 'engagement',
        accessorFn: (engagement) => `${engagement.key} — ${engagement.name}`,
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Engagement',
        cell: ({ row }) => {
          const engagement = row.original
          return (
            <a
              href={engagementDetailHref(engagement.id)}
              onClick={(event) => event.stopPropagation()}
              className="text-primary font-medium hover:underline"
            >
              {engagement.key} — {engagement.name}
            </a>
          )
        },
      },
      {
        id: 'customer',
        accessorFn: (engagement) =>
          recordDisplayName(engagement.customer?.name, 'Customer unavailable', engagement.billingCustomerId),
        enableSorting: false,
        meta: { mobile: 'meta' } satisfies DataTableColumnMeta,
        header: 'Customer',
        cell: ({ row }) => {
          const engagement = row.original
          return (
            <a
              href={customerDetailHref(engagement.billingCustomerId)}
              onClick={(event) => event.stopPropagation()}
              className="text-primary hover:underline"
            >
              {recordDisplayName(engagement.customer?.name, 'Customer unavailable', engagement.billingCustomerId)}
            </a>
          )
        },
      },
      {
        id: 'type',
        accessorFn: (engagement) => formatEngagementType(engagement.type),
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-muted-foreground text-xs',
        } satisfies DataTableColumnMeta,
        header: 'Type',
      },
      {
        id: 'status',
        accessorKey: 'status',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => (
          <EngagementStatusBadge status={row.original.status} />
        ),
      },
      {
        id: 'targetEnd',
        accessorFn: (engagement) => formatUnixDay(engagement.targetEndAt),
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          cellClassName: 'text-muted-foreground text-xs',
        } satisfies DataTableColumnMeta,
        header: 'Target end',
      },
      {
        id: 'warranty',
        accessorFn: (engagement) => formatUnixDay(engagement.warrantyEndsAt),
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          cellClassName: 'text-muted-foreground text-xs',
        } satisfies DataTableColumnMeta,
        header: 'Warranty',
      },
      {
        id: 'projects',
        accessorFn: (engagement) => engagement.projects.length,
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: 'Projects',
      },
    ],
    []
  )

  return (
    <div className="rounded border" data-testid="engagements-table">
      <DataTable
        columns={columns}
        data={engagements as EngagementDto[]}
        caption="Engagements"
        getRowId={(engagement) => engagement.id}
        onRowClick={(engagement) =>
          router.push(engagementDetailHref(engagement.id))
        }
      />
    </div>
  )
}
