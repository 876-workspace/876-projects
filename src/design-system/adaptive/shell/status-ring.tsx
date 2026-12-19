import { cn } from '@/lib/utils'

import { resolveTone, type ToneName } from '../../primitives/tone'

/**
 * A small progress ring with a number in the middle, for the top bar's status
 * slot (D08): usage, open items, a score. `value` is 0 to 100.
 */
export function StatusRing({
  value,
  label,
  display,
  tone = 'info',
  className,
}: {
  value: number
  /** Read by screen readers, such as "52% of storage used". */
  label: string
  /** The number in the middle; defaults to the rounded value. */
  display?: string | number
  /** From `tone.ts`; the ring reads `--tone`. */
  tone?: ToneName
  className?: string
}) {
  const clamped = Math.min(100, Math.max(0, value))
  // A 36-unit box with an r=15 circle: the circumference is ~94.25 units.
  const circumference = 2 * Math.PI * 15
  return (
    <span
      role="img"
      aria-label={label}
      data-slot="status-ring"
      data-console-ds=""
      data-tone={resolveTone(tone)}
      className={cn('ds-status-ring', className)}
    >
      <svg
        viewBox="0 0 36 36"
        aria-hidden="true"
        className="ds-status-ring-svg"
      >
        <circle cx="18" cy="18" r="15" className="ds-status-ring-track" />
        <circle
          cx="18"
          cy="18"
          r="15"
          className="ds-status-ring-value"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
        />
      </svg>
      <span aria-hidden="true" className="ds-status-ring-text">
        {display ?? Math.round(clamped)}
      </span>
    </span>
  )
}
