import {
  metricChangeBasisPoints,
  metricChangeTone,
  type MetricDirection,
  type MetricResult,
  type MetricUnit,
} from '@876/projects/metrics'
import { formatMetricValue } from '@/components/ui/dashboard/charts/model'
import type { InsightState } from './insight-tile'
import type { InsightValueProps } from './insight-value'

export type MetricInsightOptions = {
  label: string
  direction: MetricDirection
  unitLabel?: string
  formatter?: (
    value: string,
    unit: MetricUnit,
    currency: string | null
  ) => string
}
export type MetricInsight = {
  state: InsightState
  value?: string
  context?: string
  change?: InsightValueProps['change']
}

export function metricInsight(
  result: MetricResult,
  options: MetricInsightOptions
): MetricInsight {
  if (result.status === 'unavailable') {
    const reason =
      result.error.code === 'metrics/module-disabled'
        ? 'Turned off for this organization'
        : result.error.code === 'metrics/forbidden'
          ? "You don't have access"
          : result.error.message
    return { state: { kind: 'unavailable', reason } }
  }
  const group = result.groups[0]
  if (!group)
    return { state: { kind: 'empty', message: `No ${options.label} yet` } }
  const basisPoints = metricChangeBasisPoints(group.value, group.previous)
  const comparison = result.comparisonWindow
  const period =
    comparison?.kind === 'period'
      ? comparison.period.replaceAll('-', ' ')
      : 'previous period'
  const change =
    basisPoints === null
      ? undefined
      : {
          text: `${basisPoints > 0 ? '+' : basisPoints < 0 ? '−' : ''}${Number((Math.abs(basisPoints) / 100).toFixed(2))}% vs ${period}`,
          tone: metricChangeTone(options.direction, basisPoints),
          direction: basisPoints < 0 ? ('down' as const) : ('up' as const),
        }
  return {
    state: { kind: 'ready' },
    value: (options.formatter ?? formatMetricValue)(
      group.value,
      result.unit,
      group.currency
    ),
    context: options.unitLabel,
    change,
  }
}
