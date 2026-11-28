import type { CSSProperties } from 'react'
import { cn } from '../../lib/utils.js'

import type { StatusTone } from './status-dot.js'
import type { ToneName } from '../primitives/tone.js'

const TONE_HATCH: Record<ToneName, string> = {
  positive: 'var(--projects-positive)',
  negative: 'var(--projects-negative)',
  info: 'var(--projects-info)',
  warning: 'var(--projects-warning)',
  neutral: 'var(--projects-hatch-neutral)',
  blue: 'var(--projects-blue)',
  violet: 'var(--projects-violet)',
  pink: 'var(--projects-pink)',
  green: 'var(--projects-green)',
  amber: 'var(--projects-amber)',
  teal: 'var(--projects-teal)',
  slate: 'var(--projects-slate)',
}

function percent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  return Math.min(100, Math.max(0, (value / max) * 100))
}

/**
 * Signature hatched proportion bar. The fill color carries state; grey is
 * the unselected or neutral proportion. Renders a progressbar when a
 * label is given so assistive tech announces the value.
 */
export function HatchBar({
  value,
  max = 100,
  tone = 'neutral',
  target,
  label,
  className,
}: {
  value: number
  max?: number
  tone?: ToneName
  /** Optional target marker, in the same units as value. */
  target?: number
  label?: string
  className?: string
}) {
  const width = percent(value, max)
  return (
    <div
      className={cn('hatch-track', className)}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? max : undefined}
      aria-valuenow={label ? Math.round(width) : undefined}
    >
      <i
        aria-hidden="true"
        className="hatch-fill"
        style={
          {
            width: `${width}%`,
            '--projects-hatch-c': TONE_HATCH[tone],
          } as CSSProperties
        }
      />
      {target === undefined ? null : (
        <span
          aria-hidden="true"
          className="hatch-target"
          style={{ left: `${percent(target, max)}%` }}
        />
      )}
    </div>
  )
}

/**
 * Segmented verification bar: passed, failed, pending and skipped share
 * one track in state order. Pair with count chips beneath for the numbers.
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
  const segments: Array<{ value: number; tone: StatusTone }> = [
    { value: passed, tone: 'positive' },
    { value: failed, tone: 'negative' },
    { value: pending, tone: 'info' },
    { value: skipped, tone: 'neutral' },
  ]
  let start = 0
  return (
    <div
      className={cn('hatch-track', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      {segments.map((segment, index) => {
        const width = percent(segment.value, total)
        const left = percent(start, total)
        start += segment.value
        if (width <= 0) return null
        return (
          <i
            key={index}
            aria-hidden="true"
            className="hatch-fill"
            style={
              {
                left: `${left}%`,
                width: `${width}%`,
                '--projects-hatch-c': TONE_HATCH[segment.tone],
              } as CSSProperties
            }
          />
        )
      })}
    </div>
  )
}
