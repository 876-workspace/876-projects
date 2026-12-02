import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { WorkReportData } from '@/features/reports/components/work-report-data'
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

export const metadata: Metadata = { title: 'Work report' }

const WORK_REPORT_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Completed' },
  { label: 'Overdue' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function WorkReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'issues'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)

  return (
    <Page>
      <ReportBreadcrumb current="Work report" period={period} />
      <ResourceToolbar
        title="Work report"
        description="Completed and overdue work in the selected period."
        controls={
          <>
            <ReportPeriodNav
              basePath="/reports/work"
              from={period.from}
              to={period.to}
            />
            <CsvExportLink
              href={csvExportHref('work', { period })}
              download="work-report.csv"
            />
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <ReportLinks current="work" period={period} />

        <Suspense
          fallback={
            <DataTableSkeleton
              columns={WORK_REPORT_SKELETON_COLUMNS}
              rows={4}
            />
          }
        >
          <WorkReportData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </Page>
  )
}
