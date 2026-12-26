import type {
  CellValue,
  NormalizedReportQuery,
  ReportDefinition,
  ReportWarning,
} from '@876/projects/reports'
import type { ReportPeriod } from '@876/projects/metrics'

import type { ProjectsError } from '../../../http/errors.js'
import type { UsageMoneyViewer } from '../../delivery/index.js'
import type { CalcInput } from '../../statistics/statistics.types.js'
import type { ReportReadAccess } from '../reports.repository.js'

export type ReportCells = Record<string, CellValue>

/**
 * What an executor is given. `tenantId`, `scope`, `access`, `now` and `window`
 * are the same inputs a metric runner receives.
 */
export type ReportContext = Pick<
  CalcInput,
  'tenantId' | 'scope' | 'access' | 'now' | 'window'
> & {
  organizationId: string
  /** Whose payments the caller may see. */
  money: UsageMoneyViewer
  timezone: string
  definition: ReportDefinition
  query: NormalizedReportQuery
}

export type ReportData = {
  /** One base row per record, holding every column and filter field. */
  rows: ReportCells[]
  warnings?: ReportWarning[]
  /** Totals the columns cannot be summed into, over the filtered base rows. */
  totals?: (rows: readonly ReportCells[]) => ReportCells
}

export type ExecutorResult =
  { data: ReportData; error: null } | { data: null; error: ProjectsError }

export type ReportExecutor = (context: ReportContext) => Promise<ExecutorResult>

export const done = (data: ReportData): ExecutorResult => ({
  data,
  error: null,
})

export function windowOfReport(context: ReportContext): ReportPeriod {
  if (!context.window)
    throw new Error(`Report "${context.definition.key}" needs a period.`)
  return context.window
}

/** The caller's read limits in the shape the report repository takes. */
export function repositoryAccess(
  context: ReportContext
): ReportReadAccess | undefined {
  const access = context.access
  if (!access) return undefined
  return {
    readableProjectIds: [...access.projectIds],
    ...(access.teamIds !== undefined
      ? { readableTeamIds: [...access.teamIds] }
      : {}),
  }
}

/** Basis points of a ratio as a percentage, matching the percent metrics. */
export const percent = (ratio: number | null) =>
  ratio === null ? null : Math.round(ratio * 10_000) / 100
