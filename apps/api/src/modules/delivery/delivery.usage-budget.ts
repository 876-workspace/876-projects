/** Budgets warn about usage of the month. They never refuse work. */
import { USAGE_BUDGET_KEY, usageBudgetSchema } from '@876/projects/preferences'
import type { UsageBudget } from '@876/projects/preferences'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveForProject } from '../preferences/index.js'
import { NO_MONEY_VIEWER } from './delivery.fleet-access.js'
import { produceBudgetWarningNotice } from './delivery.notice-service.js'
import type { ExecutionNoticeRow } from './delivery.repository.js'
import { aggregateUsage } from './delivery.usage-aggregate.js'
import { utcDay } from './delivery.usage-daily.js'
import { ZERO } from './delivery.usage-money.js'

type BudgetScope = {
  budget: UsageBudget
  /** Null for a budget of the whole organization. */
  projectId: string | null
}

export type BudgetStatus = BudgetScope & {
  month: string
  /** What counts against the budget. */
  spent: Prisma.Decimal
  /** The parts of a `cash` budget. */
  billed: Prisma.Decimal | null
  estimated: Prisma.Decimal | null
  /** Requests that a `cash` budget cannot count. */
  unknownFundingRequests: number
}

/** The budget for a project: its own, or the one that it inherits. */
async function budgetFor(
  organizationId: string,
  projectId: string | null
): Promise<BudgetScope | null> {
  const settings = await resolveForProject(
    organizationId,
    projectId ?? undefined,
    [USAGE_BUDGET_KEY]
  )
  // A budget only warns: the next upload of usage checks it again.
  const resolved = settings.data?.[0]
  const budget = usageBudgetSchema.safeParse(resolved?.value)
  if (!budget.success) return null
  return {
    budget: budget.data,
    projectId: resolved?.source === 'organization' ? null : projectId,
  }
}

/**
 * The month so far. Null when usage is in another currency than the budget.
 * What nobody knows is left out, so a warning is never raised too early.
 */
export async function budgetStatus(
  tenantId: string,
  scope: BudgetScope
): Promise<BudgetStatus | null> {
  const { budget, projectId } = scope
  const today = utcDay(nowUnixSeconds())
  const month = today.slice(0, 7)
  const { total } = await aggregateUsage(
    tenantId,
    { since: `${month}-01`, until: today, ...(projectId ? { projectId } : {}) },
    'project',
    NO_MONEY_VIEWER
  )
  const { money } = total.usage
  const status = {
    ...scope,
    month,
    billed: null,
    estimated: null,
    unknownFundingRequests: 0,
  }
  if (budget.measure === 'api-value') {
    if (money.apiValue === null)
      return money.requests === money.unpricedRequests
        ? { ...status, spent: ZERO }
        : null
    return money.currency === budget.currency
      ? { ...status, spent: money.apiValue }
      : null
  }
  const { unknownFundingRequests } = money
  if (money.cashState === 'none' || money.cashState === 'unknown')
    return { ...status, spent: ZERO, unknownFundingRequests }
  if (money.cash === null || money.cashCurrency !== budget.currency) return null
  const billed = money.billedCash ?? ZERO
  return {
    ...status,
    spent: money.cash,
    billed,
    estimated: money.cash.sub(billed),
    unknownFundingRequests,
  }
}

/** Warns about every budget that the usage of these projects counts for. */
export async function checkBudgets(
  organizationId: string,
  tenantId: string,
  projectIds: Iterable<string | null>
): Promise<ExecutionNoticeRow[]> {
  try {
    const budgets = new Map<string | null, BudgetScope>()
    for (const projectId of projectIds) {
      const scope = await budgetFor(organizationId, projectId)
      if (scope) budgets.set(scope.projectId, scope)
    }
    const created: ExecutionNoticeRow[] = []
    for (const budget of budgets.values()) {
      const status = await budgetStatus(tenantId, budget)
      if (status) created.push(...(await warn(tenantId, status)))
    }
    return created
  } catch {
    // The usage is stored; a warning can wait for the next upload.
    return []
  }
}

async function warn(
  tenantId: string,
  { budget, projectId, month, spent, unknownFundingRequests }: BudgetStatus
): Promise<ExecutionNoticeRow[]> {
  const amount = new Prisma.Decimal(budget.amount)
  const reached = budget.warnAtPercent
    .filter((percent) => spent.mul(100).gte(amount.mul(percent)))
    .sort((a, b) => a - b)
  if (reached.length === 0) return []
  const project = projectId
    ? await prisma.project.findFirst({
        where: { id: projectId, tenantId },
        select: { name: true },
      })
    : null
  const created: ExecutionNoticeRow[] = []
  for (const percent of reached)
    created.push(
      ...(await produceBudgetWarningNotice({
        tenantId,
        projectId,
        scope: projectId ? (project?.name ?? projectId) : 'organization',
        month,
        percent,
        budget,
        unknownFundingRequests,
      }))
    )
  return created
}
