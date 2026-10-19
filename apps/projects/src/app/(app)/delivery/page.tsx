import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ActiveNowData } from '@/features/delivery/components/active-now-data'
import { LifecycleHealthData } from '@/features/delivery/components/lifecycle-health-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Delivery' }

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Delivery"
        description="Active orchestration work and delivery reports."
        actions={
          <>
            <ProjectsButton variant="secondary" href="/delivery/ai-catalog">
              AI catalogue
            </ProjectsButton>
            <ProjectsButton variant="secondary" href="/reports/delivery">
              Delivery reports
            </ProjectsButton>
          </>
        }
      />

      <section aria-labelledby="delivery-active">
        <h2
          id="delivery-active"
          className="text-fg mb-1 text-[13.5px] font-medium"
        >
          Delivery attempts
        </h2>
        <p className="text-fg-muted mb-3 text-[12.5px]">
          Live work requires a fresh observed runtime. Unfinished attempts
          without a signal remain visible for recovery.
        </p>
        <ProjectsCard>
          <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
            <ActiveNowData orgId={orgId} limit={100} />
          </Suspense>
        </ProjectsCard>
      </section>
      <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
        <LifecycleHealthData orgId={orgId} />
      </Suspense>
    </div>
  )
}
