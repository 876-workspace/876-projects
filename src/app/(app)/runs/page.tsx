import type { Metadata } from 'next'
import { Suspense } from 'react'

import { AgentSessionsData } from '@/features/delivery/components/agent-sessions-data'
import { QualitySummaryData } from '@/features/reviews/quality-summary-data'
import { LifecycleHealthData } from '@/features/delivery/components/lifecycle-health-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Runs' }

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Runs"
        description="Active orchestration work and run reports."
        actions={
          <>
            <ProjectsButton variant="secondary" href="/runs/ai-catalog">
              AI catalogue
            </ProjectsButton>
            <ProjectsButton variant="secondary" href="/reports/runs">
              Run reports
            </ProjectsButton>
          </>
        }
      />

      <section aria-labelledby="delivery-active">
        <h2
          id="delivery-active"
          className="text-fg text-small mb-1 font-medium"
        >
          Runs
        </h2>
        <p className="text-fg-muted text-small mb-3">
          Agent sessions show current work and worker progress.
        </p>
        <ProjectsCard>
          <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
            <AgentSessionsData orgId={orgId} limit={100} />
          </Suspense>
        </ProjectsCard>
      </section>
      <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
        <LifecycleHealthData orgId={orgId} />
      </Suspense>
      <section aria-labelledby="delivery-quality">
        <h2
          id="delivery-quality"
          className="text-fg text-small mb-1 font-medium"
        >
          Review quality
        </h2>
        <ProjectsCard>
          <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
            <QualitySummaryData orgId={orgId} />
          </Suspense>
        </ProjectsCard>
      </section>
    </div>
  )
}
