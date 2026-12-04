import { plannedVsActual, priceEntries } from '../../finance/index.js'
import { listScopedProjects } from '../../statistics/datasets/projects.js'
import * as repository from '../reports.repository.js'
import { entryInputFor, toRateInput } from './pricing.js'
import {
  done,
  repositoryAccess,
  windowOfReport,
  type ReportExecutor,
} from './types.js'

export const budgetVarianceExecutor: ReportExecutor = async (context) => {
  const projects = await listScopedProjects(context)
  const ids = projects.map((project) => project.id)
  const [entries, budgets, rateRows, billings] = await Promise.all([
    repository.listReportTimeEntries(
      context.tenantId,
      windowOfReport(context),
      repositoryAccess(context)
    ),
    repository.listReportBudgets(context.tenantId, {}),
    repository.listReportRates(context.tenantId, {}),
    repository.listReportBillings(context.tenantId, ids),
  ])
  const rates = rateRows.map(toRateInput)
  const currencies = new Map(
    billings.map((billing) => [billing.projectId, billing.currency])
  )

  const rows = projects.map((project) => {
    const own = budgets.filter(
      (budget) => budget.projectId === project.id && budget.scope === 'project'
    )
    const amounts = own.flatMap((budget) => budget.amountMinor ?? [])
    const hours = own.flatMap((budget) => budget.hours ?? [])
    const budget =
      amounts.length > 0 ? amounts.reduce((sum, value) => sum + value, 0) : null
    const { totals } = priceEntries(
      entries
        .filter((entry) => entry.projectId === project.id)
        .map(entryInputFor),
      rates
    )
    const { variance } = plannedVsActual(budget, totals.costMinor)
    return {
      project: project.id,
      'project-name': project.name,
      currency: currencies.get(project.id) ?? null,
      'budget-minor': budget === null ? null : String(budget),
      'actual-cost-minor': String(totals.costMinor),
      'variance-minor': variance === null ? null : String(variance),
      'budget-minutes':
        hours.length > 0
          ? hours.reduce((sum, value) => sum + value * 60, 0)
          : null,
      'actual-minutes': totals.totalMinutes,
    }
  })
  return done({ rows })
}
