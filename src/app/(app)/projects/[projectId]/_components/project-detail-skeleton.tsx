import { Card, CardContent } from '@/design-system/data/card'

export function ProjectDetailSkeleton() {
  return (
    <div
      aria-label="Loading project details"
      className="flex min-w-0 flex-col gap-4"
    >
      <div aria-hidden="true" className="animate-pulse">
        <div className="bg-fg/[0.06] h-3 w-32 rounded" />
        <div className="bg-fg/[0.06] mt-2 h-8 w-64 rounded-lg" />
        <div className="bg-fg/[0.06] mt-2 h-3 w-full max-w-md rounded" />
      </div>
      <div aria-hidden="true" className="flex animate-pulse gap-2">
        {['one', 'two', 'three', 'four', 'five'].map((key) => (
          <div key={key} className="bg-fg/[0.06] h-8 w-20 rounded-lg" />
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-4" aria-hidden="true">
          <Card>
            <CardContent>
              <div className="bg-fg/[0.06] h-4 w-32 animate-pulse rounded" />
              <div className="bg-fg/[0.06] mt-3 h-1.5 animate-pulse rounded-full" />
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {['one', 'two', 'three', 'four', 'five'].map((key) => (
                  <div key={key} className="space-y-1.5">
                    <div className="bg-fg/[0.06] h-5 w-10 animate-pulse rounded" />
                    <div className="bg-fg/[0.06] h-3 w-14 animate-pulse rounded" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="gap-0 py-0">
            <div className="space-y-2 px-4 py-4">
              {['one', 'two', 'three'].map((key) => (
                <div
                  key={key}
                  className="bg-fg/[0.06] h-9 animate-pulse rounded-lg"
                />
              ))}
            </div>
          </Card>
        </div>
        <div className="lg:w-[280px] lg:shrink-0" aria-hidden="true">
          <Card>
            <CardContent>
              <div className="space-y-3">
                {['one', 'two', 'three', 'four'].map((key) => (
                  <div
                    key={key}
                    className="bg-fg/[0.06] h-8 animate-pulse rounded-lg"
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
