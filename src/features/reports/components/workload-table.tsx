import type { WorkloadReport } from '@/features/reports/types'

import { formatDuration } from '@/features/reports/format-duration'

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

export type WorkloadTableProps = {
  report: WorkloadReport
}

export function WorkloadTable({ report }: WorkloadTableProps) {
  return (
    <Table>
      <TableCaption className="sr-only">Workload by member</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Member</TableHead>
          <TableHead className="text-right">Assigned</TableHead>
          <TableHead className="text-right">Planned</TableHead>
          <TableHead className="text-right">Logged</TableHead>
          <TableHead className="text-right">Capacity</TableHead>
          <TableHead className="text-right">Utilisation</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>No assigned work</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          report.data.map((row) => {
            const overCapacity =
              row.utilisationPercent !== null && row.utilisationPercent > 100

            return (
              <TableRow key={row.userId}>
                <TableCell className="text-fg font-medium">
                  {row.label}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.assignedOpenItems}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatDuration(row.plannedMinutes)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatDuration(row.loggedMinutes)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.capacityMinutes === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    formatDuration(row.capacityMinutes)
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.utilisationPercent === null ? (
                    <span className="text-fg-muted">No capacity</span>
                  ) : (
                    <span
                      className={
                        overCapacity ? 'text-bad font-medium' : undefined
                      }
                    >
                      {`${Math.round(row.utilisationPercent)}%`}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
