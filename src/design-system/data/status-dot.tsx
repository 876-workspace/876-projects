import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

export type StatusTone =
  'positive' | 'negative' | 'info' | 'warning' | 'neutral'

const TONE_DOT: Record<StatusTone, string> = {
  positive: 'bg-good',
  negative: 'bg-bad',
  info: 'bg-info',
  warning: 'bg-warn',
  neutral: 'bg-fg-subtle',
}

/** Maps a workflow state category to its semantic dot tone. */
export function toneForStateCategory(
  category: string | undefined,
  waiting = false
): StatusTone {
  if (waiting) return 'warning'
  if (category === 'completed') return 'positive'
  if (category === 'in-progress' || category === 'started') return 'info'
  return 'neutral'
}

/**
 * Text status with a semantic dot. Prefer this over a badge for every value —
 * color carries meaning here, not decoration.
 */
export function StatusDot({
  tone,
  children,
  className,
  label,
}: {
  tone: StatusTone
  children?: ReactNode
  className?: string
  /**
   * Accessible label for a standalone dot (no visible text). When omitted
   * with no children, the dot is decorative.
   */
  label?: string
}) {
  if (children === undefined) {
    return (
      <span
        role={label ? 'img' : undefined}
        aria-label={label}
        title={label}
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          TONE_DOT[tone],
          className
        )}
      />
    )
  }
  return (
    <span
      className={cn(
        'text-fg-body text-caption inline-flex items-center gap-1.5 whitespace-nowrap',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', TONE_DOT[tone])}
      />
      {children}
    </span>
  )
}

/**
 * Status pill: white, hairline, colored dot ("● At risk" in the reference).
 * The dot carries the meaning; the pill never takes a tinted fill.
 */
export function StatusChip({
  tone,
  children,
  className,
}: {
  tone: StatusTone
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('projects-status-pill', className)}>
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', TONE_DOT[tone])}
      />
      <span className="truncate">{children}</span>
    </span>
  )
}
