import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export default function TriageLoading() {
  return (
    <div className="projects-page" role="status" aria-label="Loading triage">
      <ProjectsSkeleton className="h-8 w-40" />
      <ProjectsSkeleton className="mt-4 h-14 w-full" />
      <ProjectsSkeleton className="mt-2 h-14 w-full" />
      <ProjectsSkeleton className="mt-2 h-14 w-full" />
    </div>
  )
}
