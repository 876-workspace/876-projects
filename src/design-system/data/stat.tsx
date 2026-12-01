import * as React from 'react'

import { cn } from '@/lib/utils'

type StatProps = Omit<React.ComponentProps<'div'>, 'children'> & {
  label: React.ReactNode
  value: React.ReactNode
  /** `hero` is the 64px headline metric with its delta beneath. */
  variant?: 'default' | 'hero'
  /** A `DeltaPill` or other change indicator, shown beneath the value. */
  delta?: React.ReactNode
  /** One short muted line under the value or delta. */
  hint?: React.ReactNode
}

/**
 * A labelled number: 13 muted label over a tight 28/400 value, or the 64/400
 * hero with a delta pill beneath. Pass only values the page already loads.
 */
function Stat({
  label,
  value,
  variant = 'default',
  delta,
  hint,
  className,
  ...props
}: StatProps) {
  return (
    <div
      data-console-ds
      data-slot="stat"
      data-variant={variant}
      className={cn('flex min-w-0 flex-col gap-1', className)}
      {...props}
    >
      <span className="text-small text-fg-muted">{label}</span>
      <span
        className={cn(
          'text-fg truncate tabular-nums',
          variant === 'hero' ? 'text-display' : 'text-stat'
        )}
      >
        {value}
      </span>
      {delta ? <div className="mt-1 flex">{delta}</div> : null}
      {hint ? <span className="text-small text-fg-muted">{hint}</span> : null}
    </div>
  )
}

export { Stat, type StatProps }
