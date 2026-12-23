import type { UsageTone } from '@876/projects/contracts'
import { cn } from '@/lib/utils'

/**
 * The colour of a share used: a healthy limit is blue, not the grey of a
 * disabled one. The ring and every meter read their tone from here.
 */
export function usageToneName(
  tone: UsageTone
): 'info' | 'warning' | 'negative' {
  return tone === 'neutral' ? 'info' : tone
}

/** A meter of the share used; colour only says how close it is to full. */
export function UsedMeter({
  usedPercent,
  tone,
  label,
  size = 'row',
  muted = false,
}: {
  usedPercent: number
  tone: UsageTone
  /** What the meter reads out; leave it out where the text beside it already says so. */
  label?: string
  /** `card` is the kit's full height, `row` the thin one. */
  size?: 'card' | 'row'
  /** An older reading: the same tone, quieter. */
  muted?: boolean
}) {
  return (
    <div
      {...(label
        ? {
            role: 'meter',
            'aria-label': label,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': usedPercent,
          }
        : { 'aria-hidden': true })}
      data-tone={usageToneName(tone)}
      data-muted={muted || undefined}
      className={cn(
        'ds-meter min-w-0 flex-1',
        size === 'row' && 'h-1.5',
        muted && 'opacity-50'
      )}
    >
      <div
        className="h-full rounded-(--console-radius-pill) bg-(--tone)"
        style={{ width: `${Math.min(100, usedPercent)}%` }}
      />
    </div>
  )
}
