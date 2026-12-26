/** How a figure moved since the previous period. */
import { metricChangeBasisPoints } from '@876/projects/metrics'

import { describeChange } from '@/components/ui/dashboard/charts/model'

export type UsageChange = {
  direction: 'up' | 'down'
  text: string
  /** More usage is neither good nor bad. */
  tone: 'neutral'
}

/** Amounts of the API have at most this many digits behind the point. */
const AMOUNT_SCALE = 12

/** An exact amount as a whole number of its smallest unit. */
function wholeUnits(value: number | string): string {
  if (typeof value === 'number') return String(Math.round(value))
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(
    whole + fraction.slice(0, AMOUNT_SCALE).padEnd(AMOUNT_SCALE, '0')
  ).toString()
}

/** Null when either figure is missing, or when there was nothing before. */
export function usageChange(
  current: number | string | null,
  previous: number | string | null | undefined
): UsageChange | null {
  if (current === null || previous === null || previous === undefined)
    return null
  const change = describeChange(
    metricChangeBasisPoints(wholeUnits(current), wholeUnits(previous))
  )
  return change && change.basisPoints !== 0
    ? { direction: change.direction, text: change.text, tone: 'neutral' }
    : null
}

/** The change of a share, in percentage points. */
export function shareChange(
  current: number | null,
  previous: number | null | undefined
): UsageChange | null {
  if (current === null || previous === null || previous === undefined)
    return null
  const points = Math.round((current - previous) * 1_000) / 10
  return points === 0
    ? null
    : {
        direction: points > 0 ? 'up' : 'down',
        text: `${Math.abs(points).toFixed(1)} pts`,
        tone: 'neutral',
      }
}
