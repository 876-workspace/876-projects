import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Work-item identity row: the semantic icon lives in a stable leading rail
 * while the title and all identity metadata share one content column, so
 * every content line starts at the same x-position. Iconless rows keep the
 * empty rail instead of shifting left. Layout only — callers own the
 * title/metadata typography through the className slots.
 */
export function WorkItemRow({
  icon,
  title,
  metadata,
  className,
  titleClassName,
  metadataClassName,
}: {
  icon?: ReactNode
  title: ReactNode
  metadata?: ReactNode
  className?: string
  titleClassName?: string
  metadataClassName?: string
}) {
  return (
    <span
      className={cn(
        'grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-1.5',
        className
      )}
    >
      <span className="flex w-5 shrink-0 justify-center pt-px">{icon}</span>
      <span className="min-w-0">
        <span className={cn('block min-w-0', titleClassName)}>{title}</span>
        {metadata ? (
          <span className={cn('mt-0.5 block min-w-0', metadataClassName)}>
            {metadata}
          </span>
        ) : null}
      </span>
    </span>
  )
}
