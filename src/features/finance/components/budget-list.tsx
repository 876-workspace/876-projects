import type { Budget } from '@876/projects'
import Link from 'next/link'

import {
  formatDay,
  formatMoneyOrUnpriced,
} from '@/features/finance/format-money'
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
  if (budget.scope === 'goal')
    return `Goal ${budget.goalId ?? '—'}`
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
      <Card>
        <CardHeader>
          <CardTitle>Hour budgets</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Hour budgets</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Scope</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead>Alert at</TableHead>
                <TableHead>Period</TableHead>
                {canEdit ? <TableHead aria-label="Actions" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {budgets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canEdit ? 5 : 4} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No budgets yet</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                budgets.map((budget) => (
                  <TableRow key={budget.id}>
                    <TableCell className="text-fg font-medium">
                      {budgetScopeLabel(budget)}
                    </TableCell>
                    <TableCell>
                      {budgetAmountLabel(budget, currency)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {budget.thresholdPercent}%
                    </TableCell>
                    <TableCell>{budgetPeriodLabel(budget)}</TableCell>
                    {canEdit ? (
                      <TableCell className="text-right">
                        <Link
                          className="focus-visible:outline-info text-small rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                          href={`${editBaseHref}/${encodeURIComponent(budget.id)}/edit`}
                        >
                          Edit
                        </Link>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${budgets.length} budgets in this view`}
        </CardFooter>
      </Card>
      {canEdit ? (
        <div>
          <Link
            className="focus-visible:outline-info text-small rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            href={newHref}
          >
            Add budget
          </Link>
        </div>
      ) : null}
    </div>
  )
}
