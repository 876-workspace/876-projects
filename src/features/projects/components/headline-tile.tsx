import Link from 'next/link'
import type { MetricResult } from '@876/projects/metrics'

import {
  InsightTile,
  InsightValue,
  metricInsight,
  type InsightState,
} from '@/design-system/insights'
import { metricCount } from '@/features/projects/headline-metrics'

export type HeadlineTileProps = {
  title: string
  state: InsightState
  value?: string
  context?: string
  tone?: 'warning' | 'negative'
  href?: string
}

/** One compact headline tile; a ready value links to the list it counts. */
export function HeadlineTile({
  title,
  state,
  value,
  context,
  tone,
  href,
}: HeadlineTileProps) {
  const body = (
    <InsightValue value={value ?? '0'} context={context} tone={tone} />
  )
  return (
    <InsightTile title={title} size="compact" state={state}>
      {href ? (
        <Link
          href={href}
          className="focus-visible:outline-info flex min-h-11 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {body}
        </Link>
      ) : (
        body
      )}
    </InsightTile>
  )
}

/** A count metric as tile props. A zero count is a ready 0, never empty. */
export function countTileProps(
  result: MetricResult,
  label: string
): Pick<HeadlineTileProps, 'state' | 'value'> {
  if (result.status === 'unavailable')
    return metricInsight(result, { label, direction: 'down-is-good' })
  return { state: { kind: 'ready' }, value: String(metricCount(result) ?? 0n) }
}

/** The sum of several count metrics; any unavailable part makes the tile unavailable. */
export function sumTileProps(
  results: MetricResult[],
  label: string
): Pick<HeadlineTileProps, 'state' | 'value'> {
  const unavailable = results.find((result) => result.status === 'unavailable')
  if (unavailable) return countTileProps(unavailable, label)
  const total = results.reduce(
    (sum, result) => sum + (metricCount(result) ?? 0n),
    0n
  )
  return { state: { kind: 'ready' }, value: String(total) }
}
