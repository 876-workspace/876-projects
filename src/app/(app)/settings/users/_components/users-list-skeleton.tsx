import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export function UsersListSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <ProjectsSkeleton className="h-64" />
    </div>
  )
}
