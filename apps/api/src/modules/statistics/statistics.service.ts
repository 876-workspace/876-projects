import {
  bucketBoundaries,
  pickGranularity,
  projectsMetricRegistry,
  resolveComparison,
  resolvePeriod,
  validateMetricRequest,
  type Granularity,
  type MetricDefinition,
  type MetricGroup,
  type MetricQuery,
  type MetricQueryResponse,
  type MetricRequest,
  type MetricResult,
  type MetricResultWindow,
  type PeriodBucket,
  type ReportPeriod,
} from '@876/projects/metrics'

import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import { metricRunners } from './metric-runners.js'
import {
  MetricUnavailableError,
  type CalcGroupResult,
  type CalcInput,
  type CalcResult,
  type ReadAccess,
} from './statistics.types.js'

const DEFAULT_TIMEZONE = 'UTC'
const DEFAULT_BREAKDOWN_LIMIT = 10
/** A snapshot is always "now"; this much slack lets a client's clock differ slightly. */
const AS_OF_SLACK_SECONDS = 300
const MAX_RANGE_SECONDS = 5 * 366 * 86_400

export type StatisticsAccess = {
  /** `null` when the caller may read every Project. */
  readable: ReadAccess | null
  /** The session principal's permissions; `null` when the caller has no permission list. */
  permissions: readonly string[] | null
}

export function unavailable(
  key: string,
  code: string,
  message: string
): MetricResult {
  return {
    object: 'metric-result',
    status: 'unavailable',
    key,
    error: { code, message },
  }
}

export function invalid(key: string, message: string): MetricResult {
  return unavailable(key, 'metrics/invalid-request', message)
}

/** The definitions whose required modules are all on for the organization. */
export function listDefinitions(
  modules: readonly string[]
): MetricDefinition[] {
  return projectsMetricRegistry
    .list()
    .filter((definition) =>
      definition.scopes.some((scope) => scope !== 'platform')
    )
    .filter((definition) =>
      (definition.requires?.modules ?? []).every((module) =>
        modules.includes(module)
      )
    )
}

export type Windows = {
  period: ReportPeriod | null
  comparison: ReportPeriod | null
  resultWindow: MetricResultWindow
  comparisonWindow: MetricResultWindow | null
  granularity: Granularity | null
  spine: PeriodBucket[] | null
  comparisonSpine: PeriodBucket[] | null
}

/** Resolves the request's windows, or explains why they are invalid. */
export function resolveWindows(
  definition: MetricDefinition,
  request: MetricRequest,
  timezone: string,
  now: number
): { data: Windows; error: null } | { data: null; error: string } {
  const window = request.window

  if (definition.temporal === 'snapshot') {
    const asOf = window?.kind === 'as-of' ? (window.asOf ?? now) : now
    if (Math.abs(asOf - now) > AS_OF_SLACK_SECONDS)
      return {
        data: null,
        error:
          'Projects calculates snapshot metrics for the current moment only; leave asOf out.',
      }

    return {
      data: {
        period: null,
        comparison: null,
        resultWindow: { kind: 'as-of', asOf: now, timezone },
        comparisonWindow: null,
        granularity: null,
        spine: null,
        comparisonSpine: null,
      },
      error: null,
    }
  }

  try {
    const periodKey =
      window?.kind === 'period' ? window.period : definition.defaultPeriod!
    const period = resolvePeriod(periodKey, {
      timezone,
      now,
      ...(window?.kind === 'period'
        ? { from: window.from, to: window.to }
        : {}),
    })
    if (period.to - period.from > MAX_RANGE_SECONDS)
      return { data: null, error: 'The window is longer than 5 years.' }
    const comparison = request.compare
      ? resolveComparison({
          period: periodKey,
          window: period,
          mode: request.compare,
          timezone,
          now,
        })
      : null
    // Results carry Unix seconds, which are never negative.
    if (period.from < 0 || (comparison && comparison.from < 0))
      return { data: null, error: 'The window reaches back before 1970.' }
    const granularity: Granularity | null =
      request.granularity === undefined
        ? null
        : request.granularity === 'auto'
          ? pickGranularity(period, definition.granularities)
          : request.granularity

    return {
      data: {
        period,
        comparison,
        resultWindow: {
          kind: 'period',
          period: periodKey,
          ...period,
          timezone,
        },
        comparisonWindow: comparison
          ? { kind: 'period', period: periodKey, ...comparison, timezone }
          : null,
        granularity,
        spine: granularity
          ? bucketBoundaries(period, granularity, timezone)
          : null,
        comparisonSpine:
          granularity && comparison
            ? bucketBoundaries(comparison, granularity, timezone)
            : null,
      },
      error: null,
    }
  } catch (error) {
    if (error instanceof RangeError) return { data: null, error: error.message }
    throw error
  }
}

function mergeSingleGroup(
  current: CalcGroupResult,
  previous: CalcGroupResult | null,
  windows: Windows,
  request: MetricRequest
): MetricGroup {
  const spine = windows.spine
  return {
    currency: current.currency,
    value: String(current.value),
    previous: previous ? String(previous.value) : null,
    series:
      spine && current.series
        ? spine.flatMap((bucket, index) => {
            const value = current.series![index]
            // A bucket the calculation leaves out is omitted, never shown as zero.
            if (value === null) return []
            const before = previous?.series?.[index]
            return [
              {
                start: bucket.start,
                end: bucket.end,
                value: String(value ?? 0),
                // A running window is compared over its elapsed span only, so
                // later buckets have no previous value rather than a zero.
                previous:
                  before === undefined || before === null
                    ? null
                    : String(before),
              },
            ]
          })
        : null,
    breakdown: request.breakdown
      ? (current.breakdown ?? []).map((row) => ({
          key: row.key,
          label: row.label,
          value: String(row.value),
        }))
      : null,
  }
}

function mergeGroups(
  current: CalcResult,
  previous: CalcResult | null,
  windows: Windows,
  request: MetricRequest
): MetricGroup[] {
  if (current.groups && current.groups.length > 0) {
    const previousByCurrency = new Map<string | null, CalcGroupResult>()
    if (previous?.groups) {
      for (const group of previous.groups) {
        previousByCurrency.set(group.currency, group)
      }
    } else if (previous) {
      previousByCurrency.set(previous.currency ?? null, {
        currency: previous.currency ?? null,
        value: previous.value,
        series: previous.series,
        breakdown: previous.breakdown,
      })
    }
    return current.groups.map((group) =>
      mergeSingleGroup(
        group,
        previousByCurrency.get(group.currency) ?? null,
        windows,
        request
      )
    )
  }
  return [
    mergeSingleGroup(
      {
        currency: current.currency ?? null,
        value: current.value,
        series: current.series,
        breakdown: current.breakdown,
      },
      previous
        ? {
            currency: previous.currency ?? null,
            value: previous.value,
            series: previous.series,
            breakdown: previous.breakdown,
          }
        : null,
      windows,
      request
    ),
  ]
}

async function queryOne(
  tenantId: string,
  body: MetricQuery,
  request: MetricRequest,
  modules: readonly string[],
  access: StatisticsAccess,
  now: number
): Promise<MetricResult> {
  const definition: MetricDefinition | undefined = projectsMetricRegistry.get(
    request.key
  )
  if (!definition)
    return invalid(request.key, `There is no metric "${request.key}".`)
  if (!definition.scopes.includes(body.scope.type))
    return invalid(
      request.key,
      `"${definition.name}" cannot be calculated for a ${body.scope.type} scope.`
    )
  const disabled = (definition.requires?.modules ?? []).filter(
    (module) => !modules.includes(module)
  )
  if (disabled.length > 0)
    return unavailable(
      request.key,
      'metrics/module-disabled',
      `"${definition.name}" needs the ${disabled.join(', ')} module, which is off for this organization.`
    )
  if (access.permissions && !access.permissions.includes(definition.permission))
    return unavailable(
      request.key,
      'metrics/forbidden',
      `You do not have the ${definition.permission} permission this metric needs.`
    )

  const validated = validateMetricRequest(definition, request)
  if (validated.error) return invalid(request.key, validated.error.message)

  const timezone = body.timezone ?? DEFAULT_TIMEZONE
  const resolved = resolveWindows(definition, request, timezone, now)
  if (resolved.error !== null) return invalid(request.key, resolved.error)
  const windows = resolved.data

  const runner = metricRunners[definition.key]
  if (!runner)
    return unavailable(
      request.key,
      'metrics/failed',
      `"${definition.name}" has no calculation yet.`
    )

  const base: Omit<CalcInput, 'window' | 'spine' | 'breakdown'> = {
    tenantId,
    scope: body.scope,
    access: access.readable,
    now,
    limit: request.limit ?? DEFAULT_BREAKDOWN_LIMIT,
    filters: request.filters ?? {},
  }

  try {
    const [current, previous] = await Promise.all([
      runner({
        ...base,
        window: windows.period,
        spine: windows.spine,
        breakdown: request.breakdown ?? null,
      }),
      windows.comparison
        ? runner({
            ...base,
            window: windows.comparison,
            spine: windows.comparisonSpine,
            // A comparison only describes the same total, never a breakdown.
            breakdown: null,
          }).catch((error: unknown) => {
            // A comparison period with nothing to measure or no history has no previous value.
            if (error instanceof MetricUnavailableError) return null
            throw error
          })
        : Promise.resolve(null),
    ])

    return {
      object: 'metric-result',
      status: 'ok',
      key: definition.key,
      unit: definition.unit,
      temporal: definition.temporal,
      window: windows.resultWindow,
      comparisonWindow: windows.comparisonWindow,
      granularity: windows.granularity,
      groups: mergeGroups(current, previous, windows, request),
      computedAt: now,
      dataAsOf: now,
    }
  } catch (error) {
    if (error instanceof MetricUnavailableError)
      return unavailable(request.key, error.code, error.message)
    getLogger('statistics').error(
      { error, metric: definition.key },
      'Metric calculation failed'
    )
    // A failed calculation is never shown as a zero.
    return unavailable(
      request.key,
      'metrics/failed',
      `"${definition.name}" could not be calculated. Try again.`
    )
  }
}

/** Answers a batch of metrics; one failing metric never fails the batch. */
export async function queryMetrics(
  organizationId: string,
  body: MetricQuery,
  modules: readonly string[],
  access: StatisticsAccess
): Promise<ServiceResult<MetricQueryResponse>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if (
    body.scope.type === 'project' &&
    access.readable &&
    !access.readable.projectIds.includes(body.scope.id)
  )
    return { data: null, error: getError('projects/forbidden') }

  const now = nowUnixSeconds()
  const data = await Promise.all(
    body.metrics.map((request) =>
      queryOne(tenant.id, body, request, modules, access, now).catch(
        (error) => {
          getLogger('statistics').error(
            { error, metric: request.key },
            'Metric request failed'
          )
          return unavailable(
            request.key,
            'metrics/failed',
            'The metric could not be calculated. Try again.'
          )
        }
      )
    )
  )

  return { data: { object: 'list', data }, error: null }
}
