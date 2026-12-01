import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LifecycleHealthData } from '@/features/delivery/components/lifecycle-health-data'
import {
  buildRunsUsageQuery,
  buildRunUsageByRunId,
} from '@/features/delivery/components/runs-grid-model'
import { RunsWorkspace } from '@/features/delivery/components/runs-workspace'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { QualitySummaryData } from '@/features/reviews/quality-summary-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Runs' }

function serverTime() {
  return Math.floor(Date.now() / 1000)
}

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  const now = serverTime()

  const [sessionsResult, projectsResult, usageResult, memberResult, fleetResult] =
    await Promise.all([
      projects.agentSessions.list(orgId, { state: 'live', limit: 100 }),
      projects.projects.list(orgId, { limit: 100 }),
      projects.delivery.usage.summary(orgId, buildRunsUsageQuery(now)),
      loadMemberLabels(orgId),
      projects.delivery.fleet.retrieve(orgId),
    ])

  const projectOptions = (projectsResult.data?.data ?? []).map((project) => ({
    id: project.id,
    name: project.name,
  }))
  const usageByRunId = buildRunUsageByRunId(usageResult.data)

  return (
    <Page>
      <RunsWorkspace
        initialSessions={sessionsResult.data?.sessions ?? []}
        initialError={Boolean(sessionsResult.error)}
        generatedAt={now}
        initialFleet={fleetResult.data ?? null}
        projects={projectOptions}
        usageByRunId={usageByRunId}
        memberLabels={memberResult.labels}
        viewer={{ id: userId }}
      >
        <Suspense fallback={<Skeleton className="h-24" />}>
          <LifecycleHealthData orgId={orgId} />
        </Suspense>
        <section aria-labelledby="delivery-quality">
          <h2
            id="delivery-quality"
            className="text-fg text-small mb-1 font-medium"
          >
            Review quality
          </h2>
          <Card>
            <CardContent>
              <Suspense fallback={<Skeleton className="h-24" />}>
                <QualitySummaryData orgId={orgId} />
              </Suspense>
            </CardContent>
          </Card>
        </section>
      </RunsWorkspace>
    </Page>
  )
}
