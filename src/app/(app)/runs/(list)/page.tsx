import type { Metadata } from 'next'
import { Suspense } from 'react'

import { Card, CardContent } from '@/design-system/data/card'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'
import { RecoverableSection } from '@/design-system/layout/recoverable-section'
import { LifecycleHealthData } from '@/features/delivery/components/lifecycle-health-data'
import { serveListRows } from '@/features/lists/load-list'
import { RunsList } from '@/features/lists/runs-list'
import { QualitySummaryData } from '@/features/reviews/quality-summary-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Runs' }

const qualityColumns = [
  'Model',
  'Effort',
  'Harness',
  'Reviewed',
  'Coverage',
  'First-pass rate',
  'Findings',
  'Repair rate',
].map((label) => ({ label }))

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function RunsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const served = await serveListRows('projects.runs', await searchParams)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <RunsList served={served} />
      <RecoverableSection title="Lifecycle health is unavailable">
        <Suspense
          fallback={
            <Card>
              <CardContent>
                <div
                  className="grid gap-2"
                  aria-label="Loading lifecycle health"
                  role="status"
                >
                  {Array.from({ length: 10 }, (_, index) => (
                    <div key={index} className="flex justify-between gap-4">
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-4 w-6" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          }
        >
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
              <Suspense
                fallback={
                  <div aria-label="Loading review quality" role="status">
                    <DataTableSkeleton
                      columns={qualityColumns}
                      rows={3}
                      card={false}
                    />
                    <Skeleton className="h-24 md:hidden" />
                  </div>
                }
              >
                <QualitySummaryData orgId={orgId} />
              </Suspense>
            </RecoverableSection>
          </CardContent>
        </Card>
      </section>
    </Page>
  )
}
