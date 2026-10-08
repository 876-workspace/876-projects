import type {
  ActiveDeliveryWorkList,
  HomeDashboard as HomeDashboardSnapshot,
} from '@876/projects/contracts'
import type { Result } from '@876/projects'
import { AppError } from '@876/ui/app-error'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { HomeDashboard } from '@/features/home/home-dashboard'

const EMPTY_SUMMARY = {
  mine: 0,
  open: 0,
  activeRuns: 0,
  activeExecutions: 0,
  blockedRuns: 0,
  verifyingRuns: 0,
  dueSoon: 0,
}

function activeResult(
  snapshot: HomeDashboardSnapshot | null
): Result<ActiveDeliveryWorkList> {
  return {
    data: {
      object: 'list',
      data: snapshot?.activeWork ?? [],
      has_more: snapshot?.activeWorkHasMore ?? false,
      total_count: snapshot?.summary.activeRuns ?? 0,
      url: '/delivery/active',
    },
    error: null,
  }
}

export async function HomeData({
  canViewDelivery,
}: {
  canViewDelivery: boolean
}) {
  const { orgId, userId } = await requireProjectsContext()
  const result = await projects.homeDashboard.retrieve(orgId, {
    assigneeUserId: userId,
    includeDelivery: canViewDelivery,
  })
  const snapshot = result.data

  return (
    <div className="flex min-w-0 flex-col gap-5 lg:gap-7">
      {result.error ? (
        <AppError
          title="Home dashboard could not be loaded"
          error={result.error}
          variant="banner"
        />
      ) : null}
      <HomeDashboard
        canViewDelivery={canViewDelivery}
        initialActive={activeResult(snapshot)}
        initialNow={snapshot?.generatedAt ?? 0}
        summary={snapshot?.summary ?? EMPTY_SUMMARY}
        issues={snapshot?.myIssues ?? []}
        projects={snapshot?.projects ?? []}
        attention={snapshot?.attention ?? []}
        outcomes={snapshot?.recentOutcomes ?? []}
      />
    </div>
  )
}

export function HomeSkeleton() {
  return (
    <div
      className="grid min-w-0 gap-y-5 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-7"
      aria-hidden="true"
    >
      <div className="order-1 space-y-4 lg:col-span-8 lg:row-span-2">
        <div className="bg-muted h-5 w-28 animate-pulse rounded" />
        <div className="divide-y divide-border/60">
          {['one', 'two', 'three'].map((key) => (
            <div key={key} className="space-y-2 py-4">
              <div className="bg-muted h-3 w-1/3 animate-pulse rounded" />
              <div className="bg-muted h-4 w-4/5 animate-pulse rounded" />
            </div>
          ))}
        </div>
      </div>
      <div className="order-3 h-14 border-y border-border/70 lg:order-1 lg:col-span-12" />
      <div className="order-4 h-32 border-t border-border/70 lg:col-span-5" />
      <div className="order-5 h-32 border-t border-border/70 lg:col-span-7" />
    </div>
  )
}
