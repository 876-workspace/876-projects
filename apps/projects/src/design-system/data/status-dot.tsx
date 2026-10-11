import type { ReactNode } from 'react'
import { cn } from '@876/core/utils'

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
        'text-fg inline-flex items-center gap-1.5 text-xs whitespace-nowrap',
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

const TONE_SURFACE: Record<StatusTone, string> = {
  positive: 'bg-good-soft',
  negative: 'bg-bad-soft',
  info: 'bg-info-soft',
  warning: 'bg-warn-soft',
  neutral: 'bg-sunken',
}

export function StatusChip({
  tone,
  children,
}: {
  tone: StatusTone
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'rounded-pill inline-flex min-h-6 items-center px-2.5 py-0.5',
        TONE_SURFACE[tone]
      )}
    >
      <StatusDot tone={tone}>{children}</StatusDot>
    </span>
  )
}
