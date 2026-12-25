import { Skeleton } from '@/design-system/data/skeleton'

export function IssueRecordHeaderSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading issue"
      className="flex flex-col gap-3"
    >
      <Skeleton className="h-12 w-3/4" />
      <Skeleton className="h-4 w-56" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}
