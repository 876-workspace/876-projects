import type * as React from 'react'

import { cn } from '@/lib/utils'

type DeltaDirection = 'up' | 'down'
/** Sentiment. */
type DeltaTone = 'good' | 'bad' | 'neutral'

const TONE = { good: 'positive', bad: 'negative', neutral: 'neutral' } as const

/**
 * A tinted pill with a triangle and a value, such as `▼ 1.2 pts` or `▲ 6.2%`.
 * Direction is not sentiment (a cost going up is bad), so the tone defaults
 * from the direction (up green, down pink) and a caller overrides it when the
 * two differ.
 */
function DeltaPill({
  direction,
  tone,
  className,
  children,
  ...props
}: React.ComponentProps<'span'> & {
  direction: DeltaDirection
  tone?: DeltaTone
}) {
  const resolvedTone = TONE[tone ?? (direction === 'up' ? 'good' : 'bad')]

  return (
    <span
      data-slot="delta-pill"
      data-console-ds=""
      data-direction={direction}
      data-tone={resolvedTone}
      className={cn(
        'text-small inline-flex h-(--console-control-xs) w-fit shrink-0 items-center gap-1.5 rounded-(--console-radius-pill) bg-(--tone-soft) px-2.5 font-medium whitespace-nowrap text-(--tone-fg) tabular-nums shadow-[inset_0_0_0_1px_var(--tone-line)]',
        className
      )}
      {...props}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 8 8"
        className="size-2 shrink-0 text-(--tone)"
      >
        <path
          d={direction === 'up' ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z'}
          fill="currentColor"
        />
      </svg>
      {children}
    </span>
  )
}

export { DeltaPill }
export type { DeltaDirection, DeltaTone }
