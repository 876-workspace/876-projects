import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type SkeletonSection =
  'overview' | 'delivery' | 'discussion' | 'activity' | 'files'

export function IssueDetailSkeleton({
  section = 'overview',
}: {
  section?: SkeletonSection
}) {
  const isOverview = section === 'overview'

  return (
    <div aria-label="Loading issue details" className="w-full">
      <header className="pb-1">
        <div className="flex h-8 items-center justify-between sm:hidden">
          <ProjectsSkeleton className="h-4 w-16" />
          <ProjectsSkeleton className="size-8 rounded-[9px]" />
        </div>
        <ProjectsSkeleton className="h-3 w-40" />
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_28rem]">
            <ProjectsSkeleton className="h-7 w-3/4" />
            <div className="mt-2 flex h-6 items-center gap-2">
              <ProjectsSkeleton className="h-4 w-20" />
              <ProjectsSkeleton className="h-4 w-12" />
              <ProjectsSkeleton className="h-4 w-16" />
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <ProjectsSkeleton className="h-8 w-20 rounded-[9px]" />
            <ProjectsSkeleton className="h-8 w-28 rounded-[9px]" />
            <ProjectsSkeleton className="h-8 w-24 rounded-[9px]" />
          </div>
        </div>
        <ProjectsSkeleton className="mt-2 h-10 w-full sm:hidden" />
      </header>
      <nav className="mt-2 hidden gap-1 sm:flex">
        {[0, 1, 2, 3].map((item) => (
          <ProjectsSkeleton key={item} className="my-2 h-4 w-16 shrink-0" />
        ))}
      </nav>
      <div
        className={`mt-4 min-w-0 ${isOverview ? 'grid grid-cols-1 items-start gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_280px] min-[901px]:gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_320px]' : ''}`}
      >
        <section className="min-w-0">
          {section === 'overview' ? (
            <div className="space-y-5">
              <div className="space-y-3">
                <ProjectsSkeleton className="h-4 w-24" />
                <ProjectsSkeleton className="h-20 w-full" />
              </div>
              <div className="space-y-3">
                <ProjectsSkeleton className="h-4 w-36" />
                <ProjectsSkeleton className="h-32 w-full" />
              </div>
            </div>
          ) : section === 'delivery' ? (
            <ProjectsCard>
              <div className="space-y-4">
                <ProjectsSkeleton className="h-5 w-40" />
                {[0, 1, 2].map((item) => (
                  <div key={item} className="border-line border-t pt-3">
                    <ProjectsSkeleton className="h-5 w-2/3" />
                    <ProjectsSkeleton className="mt-2 h-3 w-1/2" />
                  </div>
                ))}
              </div>
            </ProjectsCard>
          ) : section === 'discussion' ? (
            <ProjectsCard>
              <div className="space-y-4">
                {[0, 1].map((item) => (
                  <div key={item} className="space-y-2">
                    <ProjectsSkeleton className="h-4 w-36" />
                    <ProjectsSkeleton className="h-16 w-full" />
                  </div>
                ))}
              </div>
            </ProjectsCard>
          ) : section === 'activity' ? (
            <ProjectsCard>
              <div className="space-y-4">
                <ProjectsSkeleton className="h-5 w-24" />
                {[0, 1, 2].map((item) => (
                  <ProjectsSkeleton key={item} className="h-8 w-full" />
                ))}
              </div>
            </ProjectsCard>
          ) : (
            <ProjectsCard>
              <div className="space-y-4">
                <ProjectsSkeleton className="h-5 w-24" />
                {[0, 1, 2].map((item) => (
                  <ProjectsSkeleton key={item} className="h-12 w-full" />
                ))}
              </div>
            </ProjectsCard>
          )}
        </section>
        {isOverview ? (
          <aside className="hidden min-[901px]:block">
            <ProjectsCard>
              <div className="space-y-3">
                <ProjectsSkeleton className="h-5 w-20" />
                {Array.from({ length: 8 }, (_, item) => (
                  <ProjectsSkeleton key={item} className="h-5 w-full" />
                ))}
              </div>
            </ProjectsCard>
            <ProjectsCard padding={false} className="mt-3 overflow-hidden">
              {Array.from({ length: 5 }, (_, item) => (
                <ProjectsSkeleton
                  key={item}
                  className="border-line h-10 w-full rounded-none border-t first:border-t-0"
                />
              ))}
            </ProjectsCard>
          </aside>
        ) : null}
      </div>
    </div>
  )
}
