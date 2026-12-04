import type { MetricResult } from '@876/projects/metrics'

/** Metric results for one scope, keyed by metric key. A failed batch keeps its message. */
export type HeadlineMetrics = {
  byKey: Record<string, MetricResult>
  error: string | null
}

/** The result for a key, or an unavailable result that says why. */
export function headlineMetric(
  metrics: HeadlineMetrics,
  key: string
): MetricResult {
  return (
    metrics.byKey[key] ?? {
      object: 'metric-result',
      status: 'unavailable',
      key,
      error: {
        code: 'metrics/failed',
        message: metrics.error ?? 'Metric not returned',
      },
    }
  )
}

/** The first group's value as a BigInt, or null when the metric is unavailable or empty. */
export function metricCount(result: MetricResult): bigint | null {
  if (result.status !== 'ok') return null
  const group = result.groups[0]
  return group ? BigInt(group.value) : 0n
}
