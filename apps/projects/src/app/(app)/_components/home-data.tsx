import type {
  ActiveDeliveryWorkList,
  HomeDashboard as HomeDashboardSnapshot,
} from '@876/projects/contracts'
import type { Result } from '@876/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { HomeDashboard } from '@/features/home/home-dashboard'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { isLiveDeliveryEnabled } from '@/lib/features'

const EMPTY_SUMMARY = {
  mine: 0,
  open: 0,
  activeRuns: 0,
  activeExecutions: 0,
  dueSoon: 0,
}

function activeResult(
  snapshot: HomeDashboardSnapshot | null
): Result<ActiveDeliveryWorkList> {
  return {
    data: {
      object: 'list',
      data: snapshot?.liveNow ?? [],
      has_more: snapshot?.liveNowHasMore ?? false,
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
  const liveDeliveryEnabled =
    canViewDelivery && (await isLiveDeliveryEnabled(userId, orgId))
  const result = await projects.homeDashboard.retrieve(orgId, {
    assigneeUserId: userId,
    includeDelivery: canViewDelivery,
  })
  const snapshot = result.data

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {result.error ? (
        <ProjectsNotice
          title="Home dashboard could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <HomeDashboard
        canViewDelivery={canViewDelivery}
        initialActive={activeResult(snapshot)}
        initialNow={snapshot?.generatedAt ?? null}
        initialStatus={result.error || !snapshot ? 'error' : 'ok'}
        initialScopes={
          liveDeliveryEnabled ? (snapshot?.liveScopes ?? []) : undefined
        }
        summary={snapshot?.summary ?? EMPTY_SUMMARY}
        issues={snapshot?.myIssues ?? []}
        projects={snapshot?.projects ?? []}
        reports={snapshot?.recentReports ?? []}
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
      <ProjectsCard>
        <div className="bg-fg/[0.06] h-4 w-32 animate-pulse rounded" />
        <div className="divide-line mt-3 divide-y">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="space-y-2 py-3">
              <div className="bg-fg/[0.06] h-3 w-2/3 animate-pulse rounded" />
              <div className="bg-fg/[0.06] h-3 w-1/3 animate-pulse rounded" />
            </div>
          ))}
        </div>
      </ProjectsCard>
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
        <ProjectsCard padding={false}>
          <div className="grid grid-cols-2 gap-2 p-[18px] sm:grid-cols-4">
            {['one', 'two', 'three', 'four'].map((key) => (
              <div key={key} className="flex flex-col items-center gap-2 py-1">
                <div className="bg-fg/[0.06] h-6 w-12 animate-pulse rounded" />
                <div className="bg-fg/[0.06] h-3 w-16 animate-pulse rounded" />
              </div>
            ))}
          </div>
        </ProjectsCard>
      </div>
      <SkeletonCard rows={3} className="lg:col-span-7" />
      <SkeletonCard rows={3} className="lg:col-span-5" />
      <SkeletonCard rows={2} className="lg:col-span-7" />
      <SkeletonCard rows={2} className="lg:col-span-5" />
    </div>
  )
}
