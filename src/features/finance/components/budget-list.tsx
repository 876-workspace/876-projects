'use client'

import type { Budget } from '@876/projects'
import Link from 'next/link'
import { useMemo } from 'react'

import {
  formatDay,
  formatMoneyOrUnpriced,
} from '@/features/finance/format-money'
import { CompleteList } from '@/features/lists/complete-list'
import { completeColumns } from '@/design-system/data/complete-table'

export type BudgetListProps = {
  budgets: readonly Budget[]
  currency: string
  newHref: string
  editBaseHref: string
  canEdit: boolean
}

function budgetAmountLabel(budget: Budget, currency: string): string {
  if (budget.amountMinor !== null && budget.amountMinor !== undefined)
    return formatMoneyOrUnpriced(budget.amountMinor, currency)
  if (budget.hours !== null && budget.hours !== undefined)
    return `${budget.hours}h`
  return '—'
}

function budgetScopeLabel(budget: Budget): string {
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

const COPY = {
  section: 'Hour budgets',
  noun: 'budgets',
  empty: { title: 'No budgets yet' },
  noResults: { title: 'No budgets match' },
}

const SEARCH = {
  placeholder: 'Search budgets…',
  text: (budget: Budget) =>
    `${budgetScopeLabel(budget)} ${budgetPeriodLabel(budget)}`,
}

export function BudgetList({
  budgets,
  currency,
  newHref,
  editBaseHref,
  canEdit,
}: BudgetListProps) {
  const { columns, href, phoneRow } = useMemo(() => {
    const href = canEdit
      ? (budget: Budget) =>
          `${editBaseHref}/${encodeURIComponent(budget.id)}/edit`
      : undefined
    return {
      href,
      columns: completeColumns<Budget>([
        {
          id: 'scope',
          label: 'Scope',
          value: budgetScopeLabel,
          cell: (budget) => (
            <span className="text-fg font-medium">
              {budgetScopeLabel(budget)}
            </span>
          ),
        },
        {
          id: 'budget',
          label: 'Budget',
          value: (budget) => budget.amountMinor ?? budget.hours,
          cell: (budget) => budgetAmountLabel(budget, currency),
        },
        {
          id: 'alert',
          label: 'Alert at',
          value: (budget) => budget.thresholdPercent,
          cell: (budget) => `${budget.thresholdPercent}%`,
        },
        {
          id: 'period',
          label: 'Period',
          value: (budget) => budget.periodStart,
          cell: budgetPeriodLabel,
        },
        ...(href
          ? [
              {
                id: 'actions',
                label: 'Actions',
                align: 'right' as const,
                cell: (budget: Budget) => (
                  <Link
                    className="focus-visible:outline-info text-small rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={href(budget)}
                  >
                    Edit
                  </Link>
                ),
              },
            ]
          : []),
      ]),
      phoneRow: {
        primary: budgetScopeLabel,
        amount: (budget: Budget) => budgetAmountLabel(budget, currency),
        secondary: (budget: Budget) => [
          `Alert at ${budget.thresholdPercent}%`,
          budgetPeriodLabel(budget),
        ],
      },
    }
  }, [canEdit, currency, editBaseHref])

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h2 className="text-fg text-heading">Hour budgets</h2>
      <CompleteList
        resource="projects.budgets"
        copy={COPY}
        rows={budgets}
        columns={columns}
        phoneRow={phoneRow}
        href={href}
        search={SEARCH}
      />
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
