import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ReportLibraryFilters } from '@/features/delivery/components/report-library-filters'
import { ReportLibraryData } from '@/features/delivery/components/report-library-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Card, CardContent } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Run reports' }

export default async function DeliveryReportLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/reports" label="Reports" />
      <Suspense
        fallback={
          <ResourceToolbar
            title="Run reports"
            description="Submission history across all dates, newest first."
          />
        }
      >
        <ReportLibraryFilters orgId={orgId} searchParams={searchParams} />
      </Suspense>
      <Card>
        <CardContent>
          <Suspense
            fallback={
              <div
                className="grid gap-4"
                aria-label="Loading run reports"
                aria-hidden="true"
              >
                <Skeleton className="h-10" />
                <Skeleton className="h-52" />
              </div>
            }
          >
            <ReportLibraryData orgId={orgId} searchParams={searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
