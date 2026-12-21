'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import type { CustomerSummaryDto } from '@876/projects/customers'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'

import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { customerDetailHref } from '../data/hrefs.js'
import { formatContactName } from './constants.js'

export function CustomersListTable({
  customers,
}: {
  customers: readonly CustomerSummaryDto[]
}) {
  const router = useRouter()

  const columns = useMemo<ColumnDef<CustomerSummaryDto, unknown>[]>(
    () => [
      {
        id: 'customer',
        accessorKey: 'name',
        enableSorting: false,
        meta: { mobile: 'primary' } satisfies DataTableColumnMeta,
        header: 'Customer',
        cell: ({ row }) => {
          const customer = row.original
          return (
            <>
              <a
                href={customerDetailHref(customer.id)}
                onClick={(event) => event.stopPropagation()}
                className="text-primary font-medium hover:underline"
              >
                {customer.name}
              </a>
              {customer.organizationName &&
              customer.organizationName !== customer.name ? (
                <div className="text-muted-foreground text-xs">
                  {customer.organizationName}
                </div>
              ) : null}
            </>
          )
        },
      },
      {
        id: 'type',
        accessorFn: (customer) =>
          `${customer.customerType}${customer.customerKind ? ` · ${customer.customerKind}` : ''}`,
        enableSorting: false,
        meta: {
          mobile: 'meta',
          cellClassName: 'text-muted-foreground text-xs',
        } satisfies DataTableColumnMeta,
        header: 'Type',
      },
      {
        id: 'primaryContact',
        accessorFn: (customer) => formatContactName(customer.primaryContact),
        enableSorting: false,
        meta: { mobile: 'hidden' } satisfies DataTableColumnMeta,
        header: 'Primary contact',
        cell: ({ row }) => {
          const customer = row.original
          return (
            <>
              <div>{formatContactName(customer.primaryContact)}</div>
              <div className="text-muted-foreground text-xs">
                {customer.primaryContact?.email ?? customer.email ?? '—'}
              </div>
            </>
          )
        },
      },
      {
        id: 'status',
        accessorKey: 'status',
        enableSorting: false,
        meta: { mobile: 'trailing' } satisfies DataTableColumnMeta,
        header: 'Status',
        cell: ({ row }) => (
          <span className="bg-muted text-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
            {row.original.status}
          </span>
        ),
      },
      {
        id: 'projects',
        accessorKey: 'projectLinkCount',
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: 'Projects',
      },
      {
        id: 'engagements',
        accessorFn: (customer) =>
          `${customer.engagementCount} ${customer.engagementCount === 1 ? 'engagement' : 'engagements'}`,
        enableSorting: false,
        meta: {
          mobile: 'meta',
          align: 'right',
        } satisfies DataTableColumnMeta,
        header: 'Engagements',
        cell: ({ row }) => {
          const customer = row.original
          return (
            <>
              {customer.engagementCount}
              {customer.activeEngagementCount > 0 ? (
                <span className="text-muted-foreground ml-1 text-xs">
                  ({customer.activeEngagementCount} active)
                </span>
              ) : null}
            </>
          )
        },
      },
    ],
    []
  )

  return (
    <div className="rounded border" data-testid="customers-table">
      <DataTable
        columns={columns}
        data={customers as CustomerSummaryDto[]}
        caption="Customers"
        getRowId={(customer) => customer.id}
        onRowClick={(customer) => router.push(customerDetailHref(customer.id))}
      />
    </div>
  )
}
