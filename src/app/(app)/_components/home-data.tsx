import Link from 'next/link'
import { completedScopeSchema } from '@876/projects/contracts'

import { DashboardData } from '@/features/insights/dashboard-data'
import { loadHomeDashboard } from '@/features/insights/load'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { loadHeadlineMetrics } from '@/features/projects/load-headline-metrics'
import { HomeDashboard } from '@/features/home/home-dashboard'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { Card, CardContent } from '@/design-system/data/card'

export async function HomeData({
  canViewDelivery,
  agentsEnabled,
  canViewCompleted,
  searchParams,
}: {
  canViewDelivery: boolean
  agentsEnabled: boolean
  canViewCompleted: boolean
  searchParams: Promise<{ completed?: string | string[] }>
}) {
  const { orgId, userId } = await requireProjectsContext()
  // A chosen dashboard replaces the default Home; none, or a failed read, keeps it.
  const chosen = await loadHomeDashboard(orgId, userId)
  if (chosen)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-heading text-fg font-medium">{chosen.name}</h2>
          <Link
            href={`/dashboards/${encodeURIComponent(chosen.id)}`}
            className="text-small inline-flex min-h-11 items-center underline"
          >
            Edit dashboard
          </Link>
        </div>
        <DashboardData orgId={orgId} userId={userId} dashboard={chosen} />
      </div>
    )
  const { completed } = await searchParams
  const selected = completedScopeSchema.safeParse(completed)
  const completedScope = selected.success ? selected.data : undefined
  const retrieveDashboard = async () => {
    const result = await projects.homeDashboard.retrieve(orgId, {
      assigneeUserId: userId,
      completedScope,
    })
    // A forged or outdated ?completed= falls back to the viewer's default view.
    return completedScope &&
      result.error?.code === 'projects/invalid-issue-filter'
      ? projects.homeDashboard.retrieve(orgId, { assigneeUserId: userId })
      : result
  }
  const user = { type: 'user' as const, id: userId }
  const organization = { type: 'organization' as const }
  const [result, myWork, userMetrics, organizationMetrics, todayMetrics] =
    await Promise.all([
      retrieveDashboard(),
      projects.myWork.retrieve(orgId, userId),
      loadHeadlineMetrics(orgId, {
        scope: user,
        metrics: [
          { key: 'issues-open' },
          { key: 'issues-in-progress' },
          { key: 'issues-blocked' },
          { key: 'issues-overdue' },
          { key: 'issues-due-soon' },
        ],
      }),
      loadHeadlineMetrics(orgId, {
        scope: organization,
        metrics: [{ key: 'executions-running' }, { key: 'executions-queued' }],
      }),
      loadHeadlineMetrics(orgId, {
        scope: organization,
        metrics: [
          {
            key: 'executions-failed',
            window: { kind: 'period', period: 'today' },
          },
        ],
      }),
    ])
  const sessions =
    canViewDelivery && agentsEnabled
      ? await projects.agentSessions.list(orgId, { state: 'live', limit: 5 })
      : { data: { sessions: [] }, error: null }
  const snapshot = result.data

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {result.error ? (
        <FailureNotice
          label="Home dashboard could not be loaded"
          error={result.error}
        />
      ) : null}
      <HomeDashboard
        canViewDelivery={canViewDelivery && agentsEnabled}
        initialSessions={sessions.data?.sessions ?? []}
        initialNow={snapshot?.generatedAt ?? null}
        initialStatus={sessions.error ? 'error' : 'ok'}
        metrics={{
          user: userMetrics,
          organization: organizationMetrics,
          organizationToday: todayMetrics,
        }}
        myWork={myWork}
        projects={snapshot?.projects ?? []}
        recentlyCompleted={!canViewCompleted ? null : snapshot?.recentlyCompleted ?? {
          scope: completedScope ?? 'everyone',
          scopes: [],
          windowSeconds: 86400,
          counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
          rows: [],
        }}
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
