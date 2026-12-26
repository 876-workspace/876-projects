import {
  resolvePeriod,
  type RelativePeriodKey,
  type ReportPeriod,
} from '@876/projects/metrics'
import {
  parseReportQuery,
  projectsReportRegistry,
  reportToCsv,
  type ReportDefinition,
  type ReportResult,
  type ReportRunQuery,
} from '@876/projects/reports'

import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { NO_MONEY_VIEWER, type UsageMoneyViewer } from '../delivery/index.js'
import type { StatisticsAccess } from '../statistics/index.js'
import { MetricUnavailableError } from '../statistics/statistics.types.js'
import * as tenants from '../tenants/index.js'
import { reportExecutors } from './executors/index.js'
import { decodeCursor, shapeReport } from './report-result.js'

/** Without `money`, what was paid is not shown. */
export type ReportAccess = StatisticsAccess & { money?: UsageMoneyViewer }

const DEFAULT_TIMEZONE = 'UTC'
const MAX_RANGE_SECONDS = 5 * 366 * 86_400

function missingModules(
  definition: ReportDefinition,
  modules: readonly string[]
) {
  return definition.requires.modules.filter(
    (module) => !modules.includes(module)
  )
}

const permitted = (
  definition: ReportDefinition,
  permissions: readonly string[] | null
) => !permissions || permissions.includes(definition.permission)

/** The definitions whose modules are on and whose permission the caller holds. */
export function listReportDefinitions(
  modules: readonly string[],
  permissions: readonly string[] | null
): ReportDefinition[] {
  return projectsReportRegistry
    .list()
    .filter(
      (definition) =>
        missingModules(definition, modules).length === 0 &&
        permitted(definition, permissions)
    )
}

function invalid(param: string, description: string): ProjectsError {
  return getError('projects/invalid-request', { param, description })
}

function periodOf(
  definition: ReportDefinition,
  query: ReportRunQuery,
  timezone: string,
  now: number
):
  | { data: (ReportPeriod & { key: RelativePeriodKey }) | null; error: null }
  | { data: null; error: ProjectsError } {
  const requested =
    query.period ??
    (definition.period.mode === 'required'
      ? { key: definition.period.default!, from: undefined, to: undefined }
      : null)
  if (!requested) return { data: null, error: null }
  try {
    const period = resolvePeriod(requested.key, {
      timezone,
      now,
      from: requested.from,
      to: requested.to,
    })
    if (period.to - period.from > MAX_RANGE_SECONDS)
      return {
        data: null,
        error: invalid('period', 'The window is longer than 5 years.'),
      }
    if (period.from < 0)
      return {
        data: null,
        error: invalid('period', 'The window reaches back before 1970.'),
      }
    return { data: { key: requested.key, ...period }, error: null }
  } catch (error) {
    if (error instanceof RangeError)
      return { data: null, error: invalid('period', error.message) }
    throw error
  }
}

async function execute(
  organizationId: string,
  input: ReportRunQuery,
  modules: readonly string[],
  access: ReportAccess,
  paged: boolean
): Promise<ServiceResult<ReportResult>> {
  const definition: ReportDefinition | undefined = projectsReportRegistry.get(
    input.key
  )
  if (!definition)
    return {
      data: null,
      error: invalid('key', `There is no report "${input.key}".`),
    }
  if (
    missingModules(definition, modules).length > 0 ||
    !permitted(definition, access.permissions)
  )
    return { data: null, error: getError('projects/forbidden') }
  const parsed = parseReportQuery(definition, input)
  if (parsed.error)
    return {
      data: null,
      error: invalid(parsed.error.param ?? 'body', parsed.error.message),
    }
  const query = parsed.data

  let offset = 0
  if (query.cursor !== undefined) {
    const decoded = decodeCursor(query.cursor)
    if (decoded === null)
      return { data: null, error: invalid('cursor', 'The cursor is invalid.') }
    offset = decoded
  }

  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if (
    query.scope.type === 'project' &&
    access.readable &&
    !access.readable.projectIds.includes(query.scope.id)
  )
    return { data: null, error: getError('projects/forbidden') }

  const now = nowUnixSeconds()
  const timezone = query.timezone ?? DEFAULT_TIMEZONE
  const period = periodOf(definition, query, timezone, now)
  if (period.error) return { data: null, error: period.error }

  try {
    const executed = await reportExecutors[
      definition.key as keyof typeof reportExecutors
    ]({
      organizationId,
      tenantId: tenant.id,
      scope: query.scope,
      access: access.readable,
      money: access.money ?? NO_MONEY_VIEWER,
      now,
      window: period.data
        ? { from: period.data.from, to: period.data.to }
        : null,
      timezone,
      definition,
      query,
    })
    if (executed.error !== null) return { data: null, error: executed.error }

    return {
      data: {
        object: 'report-result',
        report: {
          key: definition.key,
          name: definition.name,
          generatedAt: now,
        },
        context: {
          scope: query.scope,
          timezone,
          period: period.data,
          filters: query.filters ?? null,
          group: query.group,
          sort: query.sort,
        },
        ...shapeReport(
          definition,
          query,
          executed.data,
          paged ? { offset } : null
        ),
      },
      error: null,
    }
  } catch (error) {
    // A report that cannot be calculated says why; it never shows zeros.
    if (error instanceof MetricUnavailableError)
      return { data: null, error: invalid('period', error.message) }
    throw error
  }
}

export function runReport(
  organizationId: string,
  query: ReportRunQuery,
  modules: readonly string[],
  access: ReportAccess
) {
  return execute(organizationId, query, modules, access, true)
}

/** The CSV of every row a query matches. */
export async function exportReport(
  organizationId: string,
  query: ReportRunQuery,
  modules: readonly string[],
  access: ReportAccess
): Promise<ServiceResult<{ filename: string; csv: string }>> {
  const result = await execute(organizationId, query, modules, access, false)
  if (result.error !== null) return { data: null, error: result.error }
  return {
    data: {
      filename: `${result.data.report.key}.csv`,
      csv: reportToCsv(result.data),
    },
    error: null,
  }
}
