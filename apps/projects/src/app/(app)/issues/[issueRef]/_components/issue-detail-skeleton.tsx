import { Skeleton } from '@876/ui/skeleton'

type SkeletonSection =
  'overview' | 'delivery' | 'discussion' | 'activity' | 'files'

export function IssueDetailSkeleton({
  section = 'overview',
}: {
  section?: SkeletonSection
}) {
  const isOverview = section === 'overview'

  return (
    <div
      aria-label="Loading issue details"
      className="mx-auto w-full max-w-[1280px]"
    >
      <header className="876-detail-header-shell px-[var(--876-shell-gutter)] pt-2 pb-3 sm:pt-4">
        <div className="flex h-8 items-center justify-between sm:hidden">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="size-10 rounded-md" />
        </div>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 sm:mt-2">
          <div className="min-w-0 flex-[1_1_28rem]">
            <Skeleton className="h-7 w-3/4 sm:h-14" />
            <div className="mt-2 flex h-6 items-center gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-5 w-12" />
              <Skeleton className="h-5 w-16" />
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
        <Skeleton className="mt-2 h-10 w-full sm:hidden" />
      </header>
      <nav className="876-detail-header-shell 876-detail-header-tabs no-scrollbar mt-2 flex min-h-11 gap-5 overflow-hidden px-[var(--876-shell-gutter)] min-[901px]:sticky min-[901px]:top-0 min-[901px]:z-20 min-[901px]:mt-0 min-[901px]:min-h-10">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="my-3 h-4 w-16 shrink-0" />
        ))}
      </nav>
      <div
        className={`mt-4 min-w-0 px-[var(--876-shell-gutter)] ${isOverview ? 'grid grid-cols-1 items-start gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_280px] min-[901px]:gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_320px] min-[1280px]:grid-cols-[minmax(0,1fr)_360px]' : ''}`}
      >
        <section className="min-w-0 space-y-3 sm:space-y-4">
          {section === 'overview' ? (
            <>
              <div className="876-card space-y-3 p-4 sm:p-5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-20 w-full" />
              </div>
              <div className="876-card space-y-3 p-4 sm:p-5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-32 w-full" />
              </div>
            </>
          ) : section === 'delivery' ? (
            <div className="876-card space-y-4 p-4 sm:p-5">
              <Skeleton className="h-5 w-40" />
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="border-t border-[var(--876-surface-border)] pt-3"
                >
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="mt-2 h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : section === 'discussion' ? (
            <div className="876-card space-y-4 p-4 sm:p-5">
              {[0, 1].map((item) => (
                <div key={item} className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ))}
            </div>
          ) : section === 'activity' ? (
            <div className="876-card space-y-4 p-4 sm:p-5">
              <Skeleton className="h-5 w-24" />
              {[0, 1, 2].map((item) => (
                <Skeleton key={item} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            <div className="876-card space-y-4 p-4 sm:p-5">
              <Skeleton className="h-5 w-24" />
              {[0, 1, 2].map((item) => (
                <Skeleton key={item} className="h-12 w-full" />
              ))}
            </div>
          )}
        </section>
        {isOverview ? (
          <aside className="hidden min-[901px]:block">
            <div className="876-card space-y-3 p-4">
              <Skeleton className="h-5 w-20" />
              {Array.from({ length: 8 }, (_, item) => (
                <Skeleton key={item} className="h-5 w-full" />
              ))}
            </div>
            <div className="876-card mt-3 overflow-hidden p-0">
              {Array.from({ length: 5 }, (_, item) => (
                <Skeleton
                  key={item}
                  className="h-10 w-full border-t first:border-t-0"
                />
              ))}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  )
}
