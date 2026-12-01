import type { ToneName } from '@/design-system/primitives/tone'
import { cn } from '@/lib/utils'

function percent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  return Math.min(100, Math.max(0, (value / max) * 100))
}

/**
 * Segmented verification bar: passed, failed, pending and skipped share one
 * Console `.ds-meter` track using `.ds-hatch` segments in state order.
 */
export function VerificationBar({
  passed,
  failed,
  pending,
  skipped,
  label,
  className,
}: {
  passed: number
  failed: number
  pending: number
  skipped: number
  label?: string
  className?: string
}) {
  const total = passed + failed + pending + skipped
  const segments: Array<{ value: number; tone: ToneName }> = [
    { value: passed, tone: 'positive' },
    { value: failed, tone: 'negative' },
    { value: pending, tone: 'info' },
    { value: skipped, tone: 'neutral' },
  ]
  let start = 0

  return (
    <div
      data-console-ds=""
      className={cn('ds-meter w-full overflow-hidden', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      {segments.map((segment, index) => {
        const width = percent(segment.value, total)
        const left = percent(start, total)
        start += segment.value
        if (width <= 0) return null
        return (
          <span
            key={index}
            aria-hidden="true"
            data-tone={segment.tone}
            className="ds-hatch absolute inset-y-0"
            style={{ left: `${left}%`, width: `${width}%` }}
          />
        )
      })}
    </div>
  )
}
