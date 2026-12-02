import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { HomeDashboard } from '@/features/home/home-dashboard'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'

const EMPTY_SUMMARY = {
  mine: 0,
  open: 0,
  activeRuns: 0,
  activeExecutions: 0,
  dueSoon: 0,
}

export async function HomeData({
  canViewDelivery,
  agentsEnabled,
}: {
  canViewDelivery: boolean
  agentsEnabled: boolean
}) {
  const { orgId, userId } = await requireProjectsContext()
  const result = await projects.homeDashboard.retrieve(orgId, {
    assigneeUserId: userId,
    includeDelivery: canViewDelivery,
  })
  const sessions =
    canViewDelivery && agentsEnabled
      ? await projects.agentSessions.list(orgId, { state: 'live', limit: 5 })
      : { data: { sessions: [] }, error: null }
  const snapshot = result.data

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Home dashboard could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : null}
      <HomeDashboard
        canViewDelivery={canViewDelivery && agentsEnabled}
        initialSessions={sessions.data?.sessions ?? []}
        initialNow={snapshot?.generatedAt ?? null}
        initialStatus={sessions.error ? 'error' : 'ok'}
        summary={snapshot?.summary ?? EMPTY_SUMMARY}
        issues={snapshot?.myIssues ?? []}
        projects={snapshot?.projects ?? []}
        recentWork={
          snapshot?.recentWork ?? { items: [], cancelledBeforeStart: 0 }
        }
      />
    </div>
  )
}

function SkeletonCard({
  rows,
  className,
}: {
  rows: number
  className?: string
}) {
  return (
    <div className={className}>
      <Card>
        <CardContent>
          <div className="bg-fg/[0.06] h-4 w-32 animate-pulse rounded" />
          <div className="divide-line mt-3 divide-y">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index} className="space-y-2 py-3">
                <div className="bg-fg/[0.06] h-3 w-2/3 animate-pulse rounded" />
                <div className="bg-fg/[0.06] h-3 w-1/3 animate-pulse rounded" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function HomeSkeleton() {
  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12"
      aria-hidden="true"
    >
      <div className="lg:col-span-12">
        <Card className="gap-0 py-0">
          <div className="grid grid-cols-2 gap-2 p-[18px] sm:grid-cols-4">
            {['one', 'two', 'three', 'four'].map((key) => (
              <div key={key} className="flex flex-col items-center gap-2 py-1">
                <div className="bg-fg/[0.06] h-6 w-12 animate-pulse rounded" />
                <div className="bg-fg/[0.06] h-3 w-16 animate-pulse rounded" />
              </div>
            ))}
          </div>
        </Card>
      </div>
      <SkeletonCard rows={3} className="lg:col-span-7" />
      <SkeletonCard rows={3} className="lg:col-span-5" />
      <SkeletonCard rows={2} className="lg:col-span-7" />
      <SkeletonCard rows={2} className="lg:col-span-5" />
    </div>
  )
}
