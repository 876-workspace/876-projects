import type { TimeReport, TimeReportRow } from '@/features/reports/types'

import { formatDuration } from '@/features/reports/format-duration'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'

export type TimeReportTableProps = {
  report: TimeReport
}

const GROUP_LABEL: Record<TimeReport['groupBy'], string> = {
  project: 'Project',
  user: 'Member',
  issue: 'Issue',
}

function totals(rows: readonly TimeReportRow[]) {
  return rows.reduce(
    (sum, row) => ({
      billableMinutes: sum.billableMinutes + row.billableMinutes,
      nonBillableMinutes: sum.nonBillableMinutes + row.nonBillableMinutes,
    }),
    { billableMinutes: 0, nonBillableMinutes: 0 }
  )
}

export function TimeReportTable({ report }: TimeReportTableProps) {
  const sum = totals(report.data)

  return (
    <Table>
      <TableCaption className="sr-only">Time by group</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{GROUP_LABEL[report.groupBy]}</TableHead>
          <TableHead className="text-right">Billable</TableHead>
          <TableHead className="text-right">Non-billable</TableHead>
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={4} className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>No time logged</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          report.data.map((row) => (
            <TableRow key={row.key}>
              <TableCell className="text-fg font-medium">{row.label}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatDuration(row.billableMinutes)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatDuration(row.nonBillableMinutes)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatDuration(row.billableMinutes + row.nonBillableMinutes)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
      {report.data.length > 0 ? (
        <TableFooter>
          <TableRow>
            <TableCell className="text-fg font-medium">Total</TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatDuration(sum.billableMinutes)}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatDuration(sum.nonBillableMinutes)}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatDuration(sum.billableMinutes + sum.nonBillableMinutes)}
            </TableCell>
          </TableRow>
        </TableFooter>
      ) : null}
    </Table>
  )
}
