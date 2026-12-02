import type { Metadata } from 'next'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { BudgetVarianceData } from '@/features/reports/components/budget-variance-data'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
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

export const metadata: Metadata = { title: 'Budget variance' }

const BUDGET_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Budget' },
  { label: 'Actual cost' },
  { label: 'Variance' },
  { label: 'Budget hours' },
  { label: 'Actual hours' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function BudgetVarianceReportPage({
  searchParams,
}: Props) {
  redirectToHostedPage('/reports/budget-variance', {
    searchParams: await searchParams,
  })
  await requireAppAccess({
    module: ['reports', 'project-finance', 'time-tracking'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)

  return (
    <Page>
      <ReportBreadcrumb current="Budget variance" period={period} />
      <ResourceToolbar
        title="Budget variance"
        description="Budgeted versus actual cost and hours in the selected period."
        controls={
          <>
            <ReportPeriodNav
              basePath="/reports/budget-variance"
              from={period.from}
              to={period.to}
            />
            <CsvExportLink
              href={csvExportHref('budget-variance', { period })}
              download="budget-variance-report.csv"
            />
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <ReportLinks current="budget-variance" period={period} />

        <Suspense
          fallback={<DataTableSkeleton columns={BUDGET_SKELETON_COLUMNS} />}
        >
          <BudgetVarianceData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </Page>
  )
}
