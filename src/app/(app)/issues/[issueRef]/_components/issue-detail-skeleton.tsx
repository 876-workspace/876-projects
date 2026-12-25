import { Skeleton } from '@/design-system/data/skeleton'
import { Card, CardContent } from '@/design-system/data/card'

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
      <div
        className={`mt-4 min-w-0 ${isOverview ? 'grid grid-cols-1 items-start gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_280px] min-[901px]:gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_320px]' : ''}`}
      >
        <section className="min-w-0">
          {section === 'overview' ? (
            <div className="space-y-5">
              <div className="space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-20 w-full" />
              </div>
              <div className="space-y-3">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-32 w-full" />
              </div>
            </div>
          ) : section === 'delivery' ? (
            <Card>
              <CardContent>
                <div className="space-y-4">
                  <Skeleton className="h-5 w-40" />
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="border-line border-t pt-3">
                      <Skeleton className="h-5 w-2/3" />
                      <Skeleton className="mt-2 h-3 w-1/2" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : section === 'discussion' ? (
            <Card>
              <CardContent>
                <div className="space-y-4">
                  {[0, 1].map((item) => (
                    <div key={item} className="space-y-2">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-16 w-full" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : section === 'activity' ? (
            <Card>
              <CardContent>
                <div className="space-y-4">
                  <Skeleton className="h-5 w-24" />
                  {[0, 1, 2].map((item) => (
                    <Skeleton key={item} className="h-8 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent>
                <div className="space-y-4">
                  <Skeleton className="h-5 w-24" />
                  {[0, 1, 2].map((item) => (
                    <Skeleton key={item} className="h-12 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </section>
        {isOverview ? (
          <aside className="hidden min-[901px]:block">
            <Card>
              <CardContent>
                <div className="space-y-3">
                  <Skeleton className="h-5 w-20" />
                  {Array.from({ length: 8 }, (_, item) => (
                    <Skeleton key={item} className="h-5 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
            <Card className="mt-3 gap-0 overflow-hidden py-0">
              {Array.from({ length: 5 }, (_, item) => (
                <Skeleton
                  key={item}
                  className="border-line h-10 w-full rounded-none border-t first:border-t-0"
                />
              ))}
            </Card>
          </aside>
        ) : null}
      </div>
    </div>
  )
}
