import { Skeleton } from '@/design-system/data/skeleton'

export function UsageHistorySkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading usage history"
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-9 w-full max-w-xl" />
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
      <Skeleton className="h-48" />
    </div>
  )
}
