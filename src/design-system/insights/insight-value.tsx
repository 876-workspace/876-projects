import {
  DeltaPill,
  type DeltaDirection,
  type DeltaTone,
} from '@/design-system/primitives/delta-pill'
import { cn } from '@/lib/utils'

export type InsightValueProps = {
  value: string
  context?: string
  change?: { text: string; tone: DeltaTone; direction: DeltaDirection }
  tone?: 'warning' | 'negative'
}
export function InsightValue({
  value,
  context,
  change,
  tone,
}: InsightValueProps) {
  const zero = /^[-+]?0(?:[.,]0+)?(?:%|s|m|h)?$/.test(value.trim())
  return (
    <div
      data-console-ds
      data-slot="insight-value"
      className="flex min-w-0 flex-wrap items-baseline gap-2"
    >
      <span
        data-tone={tone}
        className={cn(
          'text-stat tabular-nums',
          zero ? 'text-fg-muted' : tone && 'text-(--tone-fg)'
        )}
      >
        {value}
      </span>
      {tone && !zero && (
        <span className="text-caption text-fg-muted">
          {tone === 'warning' ? 'Attention' : 'Failure'}
        </span>
      )}
      {context && <span className="text-caption text-fg-muted">{context}</span>}
      {change && (
        <DeltaPill direction={change.direction} tone={change.tone}>
          {change.text}
          <span className="sr-only">
            {' '}
            {change.direction === 'up' ? 'increase' : 'decrease'}
          </span>
        </DeltaPill>
      )}
    </div>
  )
}
