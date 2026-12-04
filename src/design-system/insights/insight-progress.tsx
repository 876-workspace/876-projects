import { HatchBar } from '@/design-system/data/hatch-bar'
import { InsightBreakdown, type InsightSegment } from './insight-breakdown'

export type InsightProgressProps = {
  completed: number
  total: number
  segments?: InsightSegment[]
  /** Accessible name of the bar: say what is measured. */
  label?: string
}
export function InsightProgress({
  completed,
  total,
  segments,
  label = 'Completed',
}: InsightProgressProps) {
  if (total <= 0)
    return <p className="text-small text-fg-muted">Nothing to measure yet</p>
  const percent = Math.min(100, Math.max(0, (completed / total) * 100))
  return (
    <div data-slot="insight-progress" className="space-y-2">
      <HatchBar label={label} value={percent} tone="positive" />
      <p className="text-small flex justify-between gap-2 tabular-nums">
        <span>
          {completed.toLocaleString()} of {total.toLocaleString()} done
        </span>
        <span>{Math.round(percent)}%</span>
      </p>
      {segments && <InsightBreakdown segments={segments} />}
    </div>
  )
}
