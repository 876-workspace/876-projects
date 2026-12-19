import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ReportLibraryFilters } from '@/features/delivery/components/report-library-filters'
import { ReportLibraryData } from '@/features/delivery/components/report-library-data'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Card, CardContent } from '@/design-system/data/card'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Execution reports' }

export default async function DeliveryReportLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <ReportBreadcrumb current="Execution reports" />
      <Suspense
        fallback={
          <PageHeader.Root>
            <PageHeader.Title>
              <PageTitle>Execution reports</PageTitle>
              <p className="sr-only">Submission history across all dates, newest first.</p>
            </PageHeader.Title>
          </PageHeader.Root>
        }
      >
        <ReportLibraryFilters orgId={orgId} searchParams={searchParams} />
      </Suspense>
      <Card>
        <CardContent className="px-0">
          <Suspense
            fallback={
              <div
                className="p-card grid gap-4"
                aria-label="Loading execution reports"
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
