import { Skeleton } from '@/design-system/data/skeleton'

export function UsersListSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <Skeleton className="h-64" />
    </div>
  )
}
