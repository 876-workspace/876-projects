import { cn } from '../lib/utils.js'
import { Skeleton } from './skeleton.js'

const MAX_LOADING_ROWS = 6

/**
 * Placeholder for the condensed row-list "list" view. Server Component, no
 * JS. Keep in sync with whatever renders that view's real rows (an avatar
 * leading a title/subtitle pair, mirroring `ListPaneItem`'s shape).
 */
function DataListSkeleton({
  rows = MAX_LOADING_ROWS,
  card = true,
  className,
}: {
  /** Number of placeholder rows. Capped at 6. */
  rows?: number
  /** Wrap in the standard `876-card` surface. */
  card?: boolean
  className?: string
}) {
  const loadingRows = Math.min(rows, MAX_LOADING_ROWS)

  const list = (
    <div aria-hidden="true" className="divide-border/60 divide-y">
      {Array.from({ length: loadingRows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-5 w-14 shrink-0 rounded-md" />
        </div>
      ))}
    </div>
  )

  if (!card) return <div className={className}>{list}</div>

  return <div className={cn('876-card overflow-hidden', className)}>{list}</div>
}

export { DataListSkeleton }
