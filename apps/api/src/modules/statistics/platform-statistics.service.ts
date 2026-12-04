import {
  projectsMetricRegistry,
  validateMetricRequest,
  type MetricDefinition,
  type MetricQueryResponse,
  type MetricResult,
  type PlatformMetricQuery,
} from '@876/projects/metrics'

import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './platform-statistics.repository.js'
import type { PlatformWindow } from './platform-statistics.repository.js'
import { invalid, resolveWindows, unavailable } from './statistics.service.js'

const DEFAULT_TIMEZONE = 'UTC'

type PlatformCount = (window: PlatformWindow | null) => Promise<number>

const needsWindow =
  (count: (window: PlatformWindow) => Promise<number>): PlatformCount =>
  (window) => {
    if (!window) throw new Error('A flow metric needs a window.')
    return count(window)
  }

/** One count per platform metric. Nothing here returns content or names an organization. */
export const platformCounters: Record<string, PlatformCount> = {
  'issues-created': needsWindow(repository.countIssuesCreated),
  'projects-active': () => repository.countActiveProjects(),
  'organizations-active': needsWindow(repository.countActiveOrganizations),
  'users-active': needsWindow(repository.countActiveUsers),
  'executions-recorded': needsWindow(repository.countExecutionsRecorded),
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
  // The route's schema already refuses breakdowns, filters and series.
  if (definition.unit !== 'count')
    return invalid(request.key, 'Platform metrics are counts only.')
  const validated = validateMetricRequest(definition, request)
  if (validated.error) return invalid(request.key, validated.error.message)

  const timezone = body.timezone ?? DEFAULT_TIMEZONE
  const resolved = resolveWindows(definition, request, timezone, now)
  if (resolved.error !== null) return invalid(request.key, resolved.error)
  const windows = resolved.data
  const counter = platformCounters[definition.key]
  if (!counter)
    return unavailable(
      request.key,
      'metrics/failed',
      `"${definition.name}" has no calculation yet.`
    )

  try {
    const [current, previous] = await Promise.all([
      counter(windows.period),
      windows.comparison ? counter(windows.comparison) : Promise.resolve(null),
    ])

    return {
      object: 'metric-result',
      status: 'ok',
      key: definition.key,
      unit: definition.unit,
      temporal: definition.temporal,
      window: windows.resultWindow,
      comparisonWindow: windows.comparisonWindow,
      granularity: null,
      groups: [
        {
          currency: null,
          value: String(current),
          previous: previous === null ? null : String(previous),
          series: null,
          breakdown: null,
        },
      ],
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
