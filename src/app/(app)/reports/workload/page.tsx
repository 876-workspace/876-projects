import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { WorkloadReportData } from '@/features/reports/components/workload-data'
import { csvExportHref } from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Workload' }

const WORKLOAD_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Member' },
  { label: 'Assigned' },
  { label: 'Planned' },
  { label: 'Logged' },
  { label: 'Capacity' },
  { label: 'Utilisation' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function WorkloadReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'issues', 'time-tracking'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)

  return (
    <Page>
      <ReportBreadcrumb current="Workload" period={period} />
      <ResourceToolbar
        title="Workload"
        description="Assigned work and capacity utilisation in the selected period."
        controls={
          <>
            <ReportPeriodNav
              basePath="/reports/workload"
              from={period.from}
              to={period.to}
            />
            <CsvExportLink
              href={csvExportHref('workload', { period })}
              download="workload-report.csv"
            />
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <ReportLinks current="workload" period={period} />

        <Suspense
          fallback={<DataTableSkeleton columns={WORKLOAD_SKELETON_COLUMNS} />}
        >
          <WorkloadReportData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </Page>
  )
}
