import {
  projectsMetricRegistry,
  validateMetricRequest,
  type MetricDefinition,
  type MetricGroup,
  type MetricQueryResponse,
  type MetricResult,
  type PlatformMetricQuery,
} from '@876/projects/metrics'

import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './platform-statistics.repository.js'
import type {
  PlatformGroupResult,
  PlatformWindow,
} from './platform-statistics.repository.js'
import { invalid, resolveWindows, unavailable } from './statistics.service.js'

const DEFAULT_TIMEZONE = 'UTC'
const DEFAULT_BREAKDOWN_LIMIT = 10

export type PlatformRunnerOptions = {
  breakdown: string | null
  limit: number
}

export type PlatformRunner = (
  window: PlatformWindow | null,
  options: PlatformRunnerOptions
) => Promise<PlatformGroupResult[]>

const countRunner =
  (count: (window: PlatformWindow) => Promise<number>): PlatformRunner =>
  async (window) => {
    if (!window) throw new Error('A flow metric needs a window.')
    const value = await count(window)
    return [{ currency: null, value: String(value), breakdown: null }]
  }

const snapshotCountRunner =
  (count: () => Promise<number>): PlatformRunner =>
  async () => {
    const value = await count()
    return [{ currency: null, value: String(value), breakdown: null }]
  }

const aggregateRunner =
  (
    run: (
      window: PlatformWindow,
      breakdown: string | null,
      limit: number
    ) => Promise<PlatformGroupResult[]>
  ): PlatformRunner =>
  (window, options) => {
    if (!window) throw new Error('A flow metric needs a window.')
    return run(window, options.breakdown, options.limit)
  }

/** One aggregate runner per platform metric. Nothing here returns content or names an organization (D14). */
export const platformCounters: Record<string, PlatformRunner> = {
  'issues-created': countRunner(repository.countIssuesCreated),
  'projects-active': snapshotCountRunner(repository.countActiveProjects),
  'organizations-active': countRunner(repository.countActiveOrganizations),
  'users-active': countRunner(repository.countActiveUsers),
  'executions-recorded': countRunner(repository.countExecutionsRecorded),
  'ai-executions-platform': aggregateRunner(repository.queryPlatformAiExecutions),
  'ai-organizations-by-model': aggregateRunner(
    repository.queryPlatformAiOrganizationsByModel
  ),
  'ai-api-equivalent-cost-platform': aggregateRunner(
    repository.queryPlatformAiApiEquivalentCost
  ),
}

/** The definitions that can be calculated across the whole platform. */
export function listPlatformDefinitions(): MetricDefinition[] {
  return projectsMetricRegistry.forScope('platform')
}

async function queryOne(
  body: PlatformMetricQuery,
  request: PlatformMetricQuery['metrics'][number],
  now: number
): Promise<MetricResult> {
  // Widened: `includes` has no common element type across the literal scopes.
  const definition: MetricDefinition | undefined = projectsMetricRegistry.get(
    request.key
  )
  if (!definition || !definition.scopes.includes('platform'))
    return invalid(
      request.key,
      `"${request.key}" cannot be calculated for the platform scope.`
    )
  if (definition.unit !== 'count' && definition.unit !== 'money')
    return invalid(
      request.key,
      'Platform metrics are aggregate counts or grouped money totals only.'
    )
  const validated = validateMetricRequest(definition, request)
  if (validated.error) return invalid(request.key, validated.error.message)

  const timezone = body.timezone ?? DEFAULT_TIMEZONE
  const resolved = resolveWindows(definition, request, timezone, now)
  if (resolved.error !== null) return invalid(request.key, resolved.error)
  const windows = resolved.data
  const runner = platformCounters[definition.key]
  if (!runner)
    return unavailable(
      request.key,
      'metrics/failed',
      `"${definition.name}" has no calculation yet.`
    )

  const defaultLimit =
    definition.key === 'ai-organizations-by-model'
      ? 50
      : DEFAULT_BREAKDOWN_LIMIT
  const limit = request.limit ?? defaultLimit

  try {
    const [currentGroups, previousGroups] = await Promise.all([
      runner(windows.period, {
        breakdown: request.breakdown ?? null,
        limit,
      }),
      windows.comparison
        ? runner(windows.comparison, { breakdown: null, limit })
        : Promise.resolve(null),
    ])

    const previousByCurrency = new Map<string | null, string>()
    for (const group of previousGroups ?? []) {
      previousByCurrency.set(group.currency, group.value)
    }

    const groups: MetricGroup[] = currentGroups.map((group) => ({
      currency: group.currency,
      value: String(group.value),
      previous: previousGroups
        ? (previousByCurrency.get(group.currency) ?? null)
        : null,
      series: null,
      breakdown: request.breakdown
        ? (group.breakdown ?? []).map((row) => ({
            key: row.key,
            label: row.label,
            value: String(row.value),
          }))
        : null,
    }))

    return {
      object: 'metric-result',
      status: 'ok',
      key: definition.key,
      unit: definition.unit,
      temporal: definition.temporal,
      window: windows.resultWindow,
      comparisonWindow: windows.comparisonWindow,
      granularity: null,
      groups,
      computedAt: now,
      dataAsOf: now,
    }
  } catch (error) {
    getLogger('statistics').error(
      { error, metric: definition.key },
      'Platform metric calculation failed'
    )
    return unavailable(
      request.key,
      'metrics/failed',
      `"${definition.name}" could not be calculated. Try again.`
    )
  }
}

/** Answers a batch of platform metrics; one failing metric never fails the batch. */
export async function queryPlatformMetrics(
  body: PlatformMetricQuery
): Promise<ServiceResult<MetricQueryResponse>> {
  const now = nowUnixSeconds()
  const data = await Promise.all(
    body.metrics.map((request) => queryOne(body, request, now))
  )

  return { data: { object: 'list', data }, error: null }
}
