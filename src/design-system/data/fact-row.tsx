import * as React from 'react'

import { cn } from '@/lib/utils'

/** Holds `FactRow`s inside a card. A description list, so rows read as pairs. */
function FactList({ className, ...props }: React.ComponentProps<'dl'>) {
  return (
    <dl
      data-console-ds
      data-slot="fact-list"
      className={cn('flex flex-col', className)}
      {...props}
    />
  )
}

/**
 * One fact: 14 muted label on the left, 14/500 value on the right, 48 tall,
 * with a hairline under it except on the last row.
 */
function FactRow({
  label,
  value,
  mono = false,
  className,
}: {
  label: React.ReactNode
  value: React.ReactNode
  /** Tabular monospace for identifiers and amounts. */
  mono?: boolean
  className?: string
}) {
  return (
    <div
      data-console-ds
      data-slot="fact-row"
      className={cn(
        'border-divider flex min-h-12 items-center justify-between gap-4 border-b last:border-b-0',
        className
      )}
    >
      <dt className="text-body text-fg-muted shrink-0">{label}</dt>
      <dd
        className={cn(
          'text-body text-fg min-w-0 truncate text-right font-medium',
          mono && 'font-mono tabular-nums'
        )}
      >
        {value}
      </dd>
    </div>
  )
}

export { FactList, FactRow }
