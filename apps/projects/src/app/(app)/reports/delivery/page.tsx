import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { ReportLibraryFilters } from '@/features/delivery/components/report-library-filters'
import { ReportLibraryData } from '@/features/delivery/components/report-library-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Delivery reports' }

export default async function DeliveryReportLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href="/reports" label="Reports" className="mb-4" />
      <ResourceToolbar title="Delivery reports" refresh />
      <Suspense fallback={<div className="bg-muted h-32 animate-pulse" />}>
        <ReportLibraryFilters orgId={orgId} searchParams={searchParams} />
      </Suspense>
      <Suspense
        fallback={
          <div
            className="mt-4 grid gap-4"
            aria-label="Loading delivery reports"
          >
            <div className="bg-muted h-10 animate-pulse rounded" />
            <div className="bg-muted h-52 animate-pulse rounded" />
          </div>
        }
      >
        <ReportLibraryData orgId={orgId} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
