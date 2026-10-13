import type { Budget } from '@876/projects'
import Link from 'next/link'

import {
  formatDay,
  formatMoneyOrUnpriced,
} from '@876/projects-ui/finance/format-money'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

export type BudgetListProps = {
  budgets: readonly Budget[]
  currency: string
  newHref: string
  editBaseHref: string
  canEdit: boolean
}

export function budgetAmountLabel(budget: Budget, currency: string): string {
  if (budget.amountMinor !== null && budget.amountMinor !== undefined)
    return formatMoneyOrUnpriced(budget.amountMinor, currency)
  if (budget.hours !== null && budget.hours !== undefined)
    return `${budget.hours}h`
  return '—'
}

export function budgetScopeLabel(budget: Budget): string {
  if (budget.scope === 'milestone')
    return `Milestone ${budget.milestoneId ?? '—'}`
  if (budget.scope === 'user') return `Member ${budget.userId ?? '—'}`
  return 'Project'
}

function budgetPeriodLabel(budget: Budget): string {
  if (budget.periodStart === null && budget.periodEnd === null) return '—'
  const from = budget.periodStart === null ? '…' : formatDay(budget.periodStart)
  const to = budget.periodEnd === null ? '…' : formatDay(budget.periodEnd)
  return `${from} – ${to}`
}

export function BudgetList({
  budgets,
  currency,
  newHref,
  editBaseHref,
  canEdit,
}: BudgetListProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ProjectsTableCard
        title="Hour budgets"
        footer={`${budgets.length} budgets in this view`}
      >
        <ProjectsTable
          caption="Hour budgets"
          columns={[
            { key: 'scope', header: 'Scope' },
            { key: 'budget', header: 'Budget' },
            { key: 'alert', header: 'Alert at' },
            { key: 'period', header: 'Period' },
            ...(canEdit
              ? [{ key: 'actions', header: '', ariaLabel: 'Actions' }]
              : []),
          ]}
        >
          {budgets.length === 0 ? (
            <ProjectsTableEmpty
              colSpan={canEdit ? 5 : 4}
              title="No budgets yet"
            />
          ) : (
            budgets.map((budget) => (
              <tr key={budget.id}>
                <td className="text-fg font-medium">
                  {budgetScopeLabel(budget)}
                </td>
                <td>{budgetAmountLabel(budget, currency)}</td>
                <td className="tabular-nums">{budget.thresholdPercent}%</td>
                <td>{budgetPeriodLabel(budget)}</td>
                {canEdit ? (
                  <td className="text-right">
                    <Link
                      className="focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={`${editBaseHref}/${encodeURIComponent(budget.id)}/edit`}
                    >
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))
          )}
        </ProjectsTable>
      </ProjectsTableCard>
      {canEdit ? (
        <div>
          <Link
            className="focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            href={newHref}
          >
            Add budget
          </Link>
        </div>
      ) : null}
    </div>
  )
}
