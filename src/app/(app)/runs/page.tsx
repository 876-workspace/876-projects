import type { Metadata } from 'next'
import { unstable_rethrow } from 'next/navigation'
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
import { RecoverableSection } from '@/design-system/layout/recoverable-section'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Runs' }

function serverTime() {
  return Math.floor(Date.now() / 1000)
}

const qualityColumns = ['Model', 'Effort', 'Harness', 'Reviewed', 'Coverage', 'First-pass rate', 'Findings', 'Repair rate'].map((label) => ({ label }))

async function independent<T>(result: Promise<T>): Promise<T | null> {
  try {
    return await result
  } catch (error) {
    unstable_rethrow(error)
    return null
  }
}

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  const now = serverTime()

  const [sessionsResult, projectsResult, usageResult, memberResult, fleetResult] =
    await Promise.all([
      independent(projects.agentSessions.list(orgId, { state: 'live', limit: 100 })),
      independent(projects.projects.list(orgId, { limit: 100 })),
      independent(projects.delivery.usage.summary(orgId, buildRunsUsageQuery(now))),
      independent(loadMemberLabels(orgId)),
      independent(projects.delivery.fleet.retrieve(orgId)),
    ])

  const projectOptions = (projectsResult?.data?.data ?? []).map((project) => ({
    id: project.id,
    name: project.name,
  }))
  const usageByRunId = buildRunUsageByRunId(usageResult?.data ?? null)

  return (
    <Page>
      <RunsWorkspace
        initialSessions={sessionsResult?.data?.sessions ?? []}
        initialError={!sessionsResult || Boolean(sessionsResult.error)}
        generatedAt={now}
        initialFleet={fleetResult?.data ?? null}
        projects={projectOptions}
        usageByRunId={usageByRunId}
        memberLabels={memberResult?.labels ?? {}}
        viewer={{ id: userId }}
      >
        <RecoverableSection title="Lifecycle health is unavailable">
          <Suspense fallback={
            <Card>
              <CardContent>
                <div className="grid gap-2" aria-label="Loading lifecycle health" role="status">
                  {Array.from({ length: 10 }, (_, i) => (
                    <div key={i} className="flex justify-between gap-4">
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-4 w-6" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          }>
            <LifecycleHealthData orgId={orgId} />
          </Suspense>
        </RecoverableSection>
        <section aria-labelledby="delivery-quality">
          <h2
            id="delivery-quality"
            className="text-fg text-small mb-1 font-medium"
          >
            Review quality
          </h2>
          <Card>
            <CardContent>
              <RecoverableSection title="Review quality could not be loaded">
                <Suspense fallback={
                  <div aria-label="Loading review quality" role="status">
                    <DataTableSkeleton columns={qualityColumns} rows={3} card={false} />
                    <Skeleton className="h-24 md:hidden" />
                  </div>
                }>
                  <QualitySummaryData orgId={orgId} />
                </Suspense>
              </RecoverableSection>
            </CardContent>
          </Card>
        </section>
      </RunsWorkspace>
    </Page>
  )
}
