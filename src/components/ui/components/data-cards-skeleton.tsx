import { cn } from '../lib/utils.js'
import { Skeleton } from './skeleton.js'

const MAX_LOADING_CARDS = 6

/**
 * Placeholder for a compact directory "cards" view (avatar, name, badge, two
 * meta lines per card). Server Component, no JS, so a route's Suspense
 * fallback or `loading.tsx` can paint the grid shape immediately. Keep in
 * sync with the grid and card rhythm of the list cards it stands in for
 * (`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`, `876-card p-4`).
 */
function DataCardsSkeleton({
  count = MAX_LOADING_CARDS,
  className,
}: {
  /** Number of placeholder cards. Capped at 6. */
  count?: number
  className?: string
}) {
  const cards = Math.min(count, MAX_LOADING_CARDS)

  return (
    <div
      aria-hidden="true"
      className={cn(
        'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
        className
      )}
    >
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="876-card p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-5 w-14 shrink-0 rounded-md" />
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

export { DataCardsSkeleton }
