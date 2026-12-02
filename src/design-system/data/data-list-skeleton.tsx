import { cn } from '@/lib/utils'
import { Skeleton } from './skeleton'

const MAX_LOADING_ROWS = 6

/**
 * Placeholder for the condensed row-list "list" view. Server Component, no
 * JS. Keep in sync with whatever renders that view's real rows (a round
 * avatar leading a title/meta pair, mirroring `ListRow`'s shape).
 */
function DataListSkeleton({
  rows = MAX_LOADING_ROWS,
  card = true,
  className,
}: {
  /** Number of placeholder rows. Capped at 6. */
  rows?: number
  /** Wrap in the card surface. */
  card?: boolean
  className?: string
}) {
  const loadingRows = Math.min(rows, MAX_LOADING_ROWS)

  const list = (
    <div aria-hidden="true" className="divide-divider divide-y">
      {Array.from({ length: loadingRows }, (_, index) => (
        <div key={index} className="px-card flex h-17 items-center gap-3">
          <Skeleton className="rounded-pill size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-control-xs rounded-pill w-16 shrink-0" />
        </div>
      ))}
    </div>
  )

  if (!card) return <div className={className}>{list}</div>

  return (
    <div
      data-console-ds
      className={cn(
        'bg-panel border-line rounded-card overflow-hidden border',
        className
      )}
    >
      {list}
    </div>
  )
}

export { DataListSkeleton }
