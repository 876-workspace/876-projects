import { Skeleton } from '@/design-system/data/skeleton'

export function ReportViewerSkeleton() {
  return (
    <div
      className="flex flex-col gap-5"
      aria-label="Loading report"
      role="status"
    >
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-9 w-full max-w-xl" />
      <Skeleton className="h-24" />
      <Skeleton className="h-72" />
    </div>
  )
}
