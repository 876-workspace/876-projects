import { formatMoney } from '@876/projects-ui/finance/format-money'
import type { BudgetVarianceReport } from '@876/projects-ui/reports/types'

import { formatDuration } from '@/features/reports/format-duration'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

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
    <ProjectsCard padding={false}>
      <ProjectsTable
        caption="Budget variance by project"
        columns={[
          { key: 'project', header: 'Project' },
          { key: 'budget', header: 'Budget', className: 'text-right' },
          { key: 'actual', header: 'Actual cost', className: 'text-right' },
          { key: 'variance', header: 'Variance', className: 'text-right' },
          {
            key: 'budget-hours',
            header: 'Budget hours',
            className: 'text-right',
          },
          {
            key: 'actual-hours',
            header: 'Actual hours',
            className: 'text-right',
          },
        ]}
      >
        {report.data.length === 0 ? (
          <ProjectsTableEmpty colSpan={6} title="No budgets to compare" />
        ) : (
          report.data.map((row) => {
            const negative =
              row.varianceMinor !== null &&
              row.varianceMinor.trim().startsWith('-')

            return (
              <tr key={row.projectId}>
                <td className="text-fg font-medium">{row.name}</td>
                <td className="text-right tabular-nums">
                  <Money minor={row.budgetMinor} currency={row.currency} />
                </td>
                <td className="text-right tabular-nums">
                  <Money minor={row.actualCostMinor} currency={row.currency} />
                </td>
                <td className="text-right tabular-nums">
                  <Money
                    minor={row.varianceMinor}
                    currency={row.currency}
                    negative={negative}
                  />
                </td>
                <td className="text-right tabular-nums">
                  {row.budgetMinutes === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    formatDuration(row.budgetMinutes)
                  )}
                </td>
                <td className="text-right tabular-nums">
                  {formatDuration(row.actualMinutes)}
                </td>
              </tr>
            )
          })
        )}
      </ProjectsTable>
    </ProjectsCard>
  )
}
