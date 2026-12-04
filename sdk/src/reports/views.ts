import type { ReportPeriod } from '../metrics/periods.js'
import type {
  BudgetVarianceReport,
  CountRow,
  DeliveryMetricFigure,
  DeliveryReport,
  HealthReport,
  ProjectHealthState,
  TimeReport,
  TimeReportGroup,
  WorkloadReport,
  WorkReport,
} from '../types.js'
import type { ReportRunQuery } from './query.js'
import type { CellValue, ReportResult } from './result.js'

/**
 * The shapes the report pages and agent tools render, built from run results.
 * Each pairs the query to run with the reading of its rows.
 */

type RunQuery = Omit<ReportRunQuery, 'limit' | 'cursor'>

const scopeOf = (projectId: string | undefined): RunQuery['scope'] =>
  projectId ? { type: 'project', id: projectId } : { type: 'organization' }

const customPeriod = ({ from, to }: ReportPeriod) => ({
  key: 'custom' as const,
  from,
  to,
})

const text = (value: CellValue | undefined) =>
  value === null || value === undefined ? null : String(value)
const number = (value: CellValue | undefined) =>
  typeof value === 'number' ? value : null
const count = (value: CellValue | undefined) => number(value) ?? 0

export function workReportQuery(
  period: ReportPeriod,
  projectId?: string
): RunQuery {
  return {
    key: 'issue-summary',
    scope: scopeOf(projectId),
    period: customPeriod(period),
    group: ['status', 'type', 'assignee'],
  }
}

function countRows(result: ReportResult, column: string): CountRow[] {
  const counts = new Map<string, number>()
  for (const { cells } of result.rows) {
    const key = text(cells[column]) ?? 'unassigned'
    counts.set(key, (counts.get(key) ?? 0) + count(cells.issues))
  }
  return [...counts]
    .map(([key, value]) => ({ key, label: key, count: value }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

/** Counts of the Issues created in the period; overdue comes from its metric. */
export function toWorkReport(
  result: ReportResult,
  period: ReportPeriod
): Omit<WorkReport, 'overdue'> {
  const byState = countRows(result, 'status')
  return {
    object: 'projects.work-report',
    period,
    byState,
    byType: countRows(result, 'type'),
    byAssignee: countRows(result, 'assignee'),
    total: byState.reduce((sum, row) => sum + row.count, 0),
  }
}

export function healthReportQuery(): RunQuery {
  return { key: 'project-health', scope: { type: 'organization' } }
}

export function toHealthReport(result: ReportResult): HealthReport {
  return {
    object: 'projects.health-report',
    data: result.rows.map(({ cells }) => {
      const progress = number(cells['progress-percent'])
      return {
        projectId: String(cells.project),
        name: String(cells['project-name']),
        health: cells.health as ProjectHealthState,
        progressPercent: progress === null ? null : Math.floor(progress),
        overdue: count(cells.overdue),
        openItems: count(cells['open-items']),
        budgetConsumedPercent: number(cells['budget-consumed-percent']),
      }
    }),
  }
}

export function timeReportQuery(
  groupBy: TimeReportGroup,
  period: ReportPeriod,
  projectId?: string
): RunQuery {
  return {
    key: 'time-summary',
    scope: scopeOf(projectId),
    period: customPeriod(period),
    group: [groupBy],
  }
}

const TIME_LABELS: Record<TimeReportGroup, string> = {
  project: 'project-name',
  user: 'user',
  issue: 'issue-label',
}

export function toTimeReport(
  result: ReportResult,
  groupBy: TimeReportGroup,
  period: ReportPeriod
): TimeReport {
  return {
    object: 'projects.time-report',
    groupBy,
    period,
    data: result.rows
      .map(({ cells }) => ({
        key: text(cells[groupBy]) ?? 'unassigned',
        label: text(cells[TIME_LABELS[groupBy]]) ?? 'unassigned',
        billableMinutes: count(cells['billable-minutes']),
        nonBillableMinutes: count(cells['non-billable-minutes']),
      }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  }
}

export function budgetVarianceReportQuery(period: ReportPeriod): RunQuery {
  return {
    key: 'budget-variance',
    scope: { type: 'organization' },
    period: customPeriod(period),
  }
}

export function toBudgetVarianceReport(
  result: ReportResult,
  period: ReportPeriod
): BudgetVarianceReport {
  return {
    object: 'projects.budget-variance-report',
    period,
    data: result.rows.map(({ cells }) => ({
      projectId: String(cells.project),
      name: String(cells['project-name']),
      currency: text(cells.currency),
      budgetMinor: text(cells['budget-minor']),
      actualCostMinor: text(cells['actual-cost-minor']),
      varianceMinor: text(cells['variance-minor']),
      budgetMinutes: number(cells['budget-minutes']),
      actualMinutes: count(cells['actual-minutes']),
    })),
  }
}

export function workloadReportQuery(
  period: ReportPeriod,
  projectId?: string
): RunQuery {
  return {
    key: 'workload',
    scope: scopeOf(projectId),
    period: customPeriod(period),
  }
}

export function toWorkloadReport(
  result: ReportResult,
  period: ReportPeriod
): WorkloadReport {
  return {
    object: 'projects.workload-report',
    period,
    data: result.rows.map(({ cells }) => ({
      userId: String(cells.user),
      label: String(cells['user-label']),
      assignedOpenItems: count(cells['assigned-open-issues']),
      plannedMinutes: number(cells['planned-minutes']),
      loggedMinutes: count(cells['logged-minutes']),
      capacityMinutes: number(cells['capacity-minutes']),
      utilisationPercent: number(cells['utilisation-percent']),
    })),
  }
}

export function deliveryReportQuery(
  period: ReportPeriod,
  projectId?: string,
  unit?: string
): RunQuery {
  return {
    key: 'delivery',
    scope: scopeOf(projectId),
    period: customPeriod(period),
    ...(unit
      ? { filters: { field: 'release-unit', op: 'eq' as const, value: unit } }
      : {}),
  }
}

export function toDeliveryReport(
  result: ReportResult,
  period: ReportPeriod
): DeliveryReport {
  const totals = result.totals[0]?.cells ?? {}
  const figure = (key: string): DeliveryMetricFigure => ({
    value: number(totals[key]),
    sampleSize: count(totals[`${key}-samples`]),
    reason:
      result.warnings.find((warning) => warning.column === key)?.message ??
      null,
  })
  return {
    object: 'projects.delivery-report',
    period,
    deploymentFrequency: figure('deployment-frequency'),
    leadTimeSeconds: figure('lead-time'),
    changeFailureRate: figure('change-failure-rate'),
    timeToRestoreSeconds: figure('time-to-restore'),
    weeklySeries: result.rows.map(({ cells }) => ({
      weekStart: count(cells['week-start']),
      deployments: count(cells.deployments),
      failures: count(cells.failures),
    })),
  }
}
