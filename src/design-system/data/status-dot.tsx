import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'
import { resolveTone, type ToneName } from '../primitives/tone.js'

export type StatusTone =
  'positive' | 'negative' | 'info' | 'warning' | 'neutral'

export type StatusChipVariant = 'pill' | 'dot' | 'outline'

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
 * Compact status: muted text with a semantic dot. Used in dense places and
 * for secondary attributes where only one pill belongs on a row (D06).
 */
export function StatusDot({
  tone,
  children,
  className,
  label,
}: {
  tone: ToneName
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
        data-tone={tone}
        role={label ? 'img' : undefined}
        aria-label={label}
        title={label}
        className={cn(
          'size-1.5 shrink-0 rounded-full bg-(--tone)',
          className
        )}
      />
    )
  }
  return (
    <span
      data-tone={tone}
      className={cn(
        'text-fg-muted text-caption inline-flex items-center gap-1.5 whitespace-nowrap',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-(--tone)"
      />
      {children}
    </span>
  )
}

/**
 * Status pill (D06): tinted fill (`--tone-soft`), tone text (`--tone-fg`),
 * tone edge (`--tone-line`), and solid dot (`--tone`). `variant="dot"` renders
 * the compact dot + muted text form for dense places; `variant="outline"`
 * renders a plain outlined pill with the tone dot.
 */
export function StatusChip({
  tone = 'neutral',
  variant = 'pill',
  hideNormalOnPhone = false,
  children,
  className,
}: {
  tone?: ToneName
  variant?: StatusChipVariant
  /** Hide positive/normal status on phone list rows (D06). */
  hideNormalOnPhone?: boolean
  children: ReactNode
  className?: string
}) {
  const hiddenOnPhone = hideNormalOnPhone && resolveTone(tone) === 'green'

  return (
    <span
      data-tone={tone}
      data-variant={variant}
      className={cn(
        'projects-status-pill',
        hiddenOnPhone && 'max-sm:hidden',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-(--tone)"
      />
      <span className="truncate">{children}</span>
    </span>
  )
}
