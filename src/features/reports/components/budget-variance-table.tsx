import { formatMoney } from '@/features/finance/format-money'
import type { BudgetVarianceReport } from '@/features/reports/types'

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

export type BudgetVarianceTableProps = {
  report: BudgetVarianceReport
}

function Money({
  minor,
  currency,
  negative = false,
}: {
  minor: string | null
  currency: string | null
  negative?: boolean
}) {
  if (minor === null || currency === null)
    return <span className="text-fg-muted">—</span>
  return (
    <span className={negative ? 'text-bad font-medium' : undefined}>
      {formatMoney(minor, currency)}
    </span>
  )
}

export function BudgetVarianceTable({ report }: BudgetVarianceTableProps) {
  return (
    <Table>
      <TableCaption className="sr-only">Budget variance by project</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          <TableHead className="text-right">Budget</TableHead>
          <TableHead className="text-right">Actual cost</TableHead>
          <TableHead className="text-right">Variance</TableHead>
          <TableHead className="text-right">Budget hours</TableHead>
          <TableHead className="text-right">Actual hours</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>No budgets to compare</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          report.data.map((row) => {
            const negative =
              row.varianceMinor !== null &&
              row.varianceMinor.trim().startsWith('-')

            return (
              <TableRow key={row.projectId}>
                <TableCell className="text-fg font-medium">
                  {row.name}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money minor={row.budgetMinor} currency={row.currency} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money minor={row.actualCostMinor} currency={row.currency} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money
                    minor={row.varianceMinor}
                    currency={row.currency}
                    negative={negative}
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.budgetMinutes === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    formatDuration(row.budgetMinutes)
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatDuration(row.actualMinutes)}
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
