import type { Metadata } from 'next'
import { Suspense } from 'react'
import Link from 'next/link'

import { AgentSessionsData } from '@/features/delivery/components/agent-sessions-data'
import { QualitySummaryData } from '@/features/reviews/quality-summary-data'
import { LifecycleHealthData } from '@/features/delivery/components/lifecycle-health-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Card, CardContent } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata: Metadata = { title: 'Runs' }

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <ResourceToolbar
        title="Runs"
        description="Active orchestration work and run reports."
        controls={
          <>
            <Link
              href="/runs/ai-catalog"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              AI catalogue
            </Link>
            <Link
              href="/reports/runs"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Run reports
            </Link>
          </>
        }
      />

      <div className="flex flex-col gap-6">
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
          <Card>
            <CardContent>
              <Suspense fallback={<Skeleton className="h-24" />}>
                <AgentSessionsData orgId={orgId} limit={100} />
              </Suspense>
            </CardContent>
          </Card>
        </section>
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
      </div>
    </Page>
  )
}
