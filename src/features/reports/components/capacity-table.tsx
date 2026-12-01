import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'

import { formatMinutesAsHours } from '../capacity-input.js'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'

import type { CapacityRow } from '@/types/reporting'

function editHref(capacityId: string): string {
  return `/settings/capacity/${encodeURIComponent(capacityId)}/edit`
}

export function CapacityTable({ rows }: { rows: CapacityRow[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Capacity</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableCaption className="sr-only">Capacity</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Hours per week</TableHead>
              <TableHead>Effective from</TableHead>
              <TableHead>Effective to</TableHead>
              <TableHead aria-label="Actions" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No capacity recorded</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-fg text-small font-medium">
                    {row.member}
                  </TableCell>
                  <TableCell className="text-fg text-small text-right tabular-nums">
                    {`${formatMinutesAsHours(row.minutesPerWeek)}h`}
                  </TableCell>
                  <TableCell className="text-fg text-small">
                    {formatDay(row.effectiveFrom)}
                  </TableCell>
                  <TableCell className="text-fg text-small">
                    {row.effectiveTo === null ? (
                      <span className="text-fg-muted">—</span>
                    ) : (
                      formatDay(row.effectiveTo)
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      className="focus-visible:outline-info text-caption rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={editHref(row.id)}
                    >
                      Edit
                    </Link>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-fg-muted text-caption">
        {`${rows.length} rows in this view`}
      </CardFooter>
    </Card>
  )
}
