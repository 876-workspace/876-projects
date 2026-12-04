import type { MetricQuery, MetricResult } from '@876/projects/metrics'

import { projects } from '@/lib/clients/projects'
import type { HeadlineMetrics } from './headline-metrics'

/** Loads one metric batch and never throws: a failure becomes unavailable tiles. */
export async function loadHeadlineMetrics(
  organizationId: string,
  query: MetricQuery
): Promise<HeadlineMetrics> {
  try {
    const result = await projects.metrics.query(organizationId, query)
    if (result.error)
      return { byKey: {}, error: result.error.message || 'Metrics failed' }
    const byKey: Record<string, MetricResult> = {}
    for (const metric of result.data.data) byKey[metric.key] = metric
    return { byKey, error: null }
  } catch {
    return { byKey: {}, error: 'Metrics could not be loaded' }
  }
}
