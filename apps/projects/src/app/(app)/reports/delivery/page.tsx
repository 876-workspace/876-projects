import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ReportLibraryFilters } from '@/features/delivery/components/report-library-filters'
import { ReportLibraryData } from '@/features/delivery/components/report-library-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

export const metadata: Metadata = { title: 'Delivery reports' }

export default async function DeliveryReportLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  return (
    <div className="projects-page flex flex-col gap-5">
      <ProjectsPageHeader
        eyebrow={
          <Link href="/reports" className="hover:text-fg">
            Reports
          </Link>
        }
        title="Delivery reports"
        description="Submission history across all dates, newest first."
      />
      <ProjectsTableCard
        title="Submission history"
        description="Newest submissions first."
        toolbar={
          <Suspense fallback={<ProjectsSkeleton className="h-32" />}>
            <ReportLibraryFilters
              orgId={orgId}

              searchParams={searchParams}
            />
          </Suspense>
        }
      >
        <Suspense
          fallback={
            <div
              className="grid gap-4"
              aria-label="Loading delivery reports"
              aria-hidden="true"
            >
              <ProjectsSkeleton className="h-10" />
              <ProjectsSkeleton className="h-52" />
            </div>
          }
        >
          <ReportLibraryData
            orgId={orgId}

            searchParams={searchParams}
          />
        </Suspense>
      </ProjectsTableCard>
    </div>
  )
}
