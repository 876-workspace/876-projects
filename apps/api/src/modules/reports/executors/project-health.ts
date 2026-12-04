import { budgetConsumption, priceEntries } from '../../finance/index.js'
import { getProjectProgressMany } from '../../projects/index.js'
import { listScopedProjects } from '../../statistics/datasets/projects.js'
import * as repository from '../reports.repository.js'
import { classifyHealth } from '../reports.serializers.js'
import { entryInputFor, toRateInput } from './pricing.js'
import { countByProject } from './project-rows.js'
import {
  done,
  percent,
  repositoryAccess,
  type ReportExecutor,
} from './types.js'

export const projectHealthExecutor: ReportExecutor = async (context) => {
  const projects = await listScopedProjects(context)
  const ids = projects.map((project) => project.id)
  const [progress, open, overdue, entries, budgets, rateRows] =
    await Promise.all([
      getProjectProgressMany(context.tenantId, ids),
      countByProject(context, 'open', ids),
      countByProject(context, 'overdue', ids),
      repository.listReportTimeEntries(
        context.tenantId,
        {},
        repositoryAccess(context)
      ),
      repository.listReportBudgets(context.tenantId, {}),
      repository.listReportRates(context.tenantId, {}),
    ])
  const rates = rateRows.map(toRateInput)

  const rows = projects.map((project) => {
    const openItems = open.get(project.id) ?? 0
    const late = overdue.get(project.id) ?? 0
    const { totals } = priceEntries(
      entries
        .filter((entry) => entry.projectId === project.id)
        .map(entryInputFor),
      rates
    )
    let consumed: number | null = null
    let overThreshold = false
    let overBudget = false
    for (const budget of budgets) {
      if (budget.projectId !== project.id || budget.scope !== 'project')
        continue
      const [actual, limit] =
        budget.amountMinor !== null
          ? [totals.costMinor, budget.amountMinor]
          : budget.hours !== null
            ? [totals.totalMinutes, budget.hours * 60]
            : [0, null]
      if (limit === null) continue
      const consumption = budgetConsumption(
        actual,
        limit,
        budget.thresholdPercent
      )
      if (consumed === null || consumption.percent > consumed)
        consumed = consumption.percent
      overThreshold = overThreshold || consumption.overThreshold
      overBudget = overBudget || consumption.overBudget
    }
    const work = progress.get(project.id)?.work
    return {
      project: project.id,
      'project-name': project.name,
      health: classifyHealth({
        openItems,
        overdue: late,
        budgetConsumedPercent: consumed,
        budgetOverThreshold: overThreshold,
        budgetOverBudget: overBudget,
      }),
      // Completed out of all Issues that are not canceled.
      'progress-percent': percent(work?.countRatio ?? null),
      overdue: late,
      'open-items': openItems,
      'budget-consumed-percent': consumed,
    }
  })
  return done({ rows })
}
