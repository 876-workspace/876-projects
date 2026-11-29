import type { Metadata } from 'next'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { BudgetVarianceData } from '@/features/reports/components/budget-variance-data'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { csvExportHref } from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'Budget variance' }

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
    <div className="projects-page">
      <ProjectsPageHeader
        title="Budget variance"
        description="Budgeted versus actual cost and hours in the selected period."
        actions={
          <CsvExportLink
            href={csvExportHref('budget-variance', { period })}
            download="budget-variance-report.csv"
          />
        }
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath="/reports/budget-variance"
          from={period.from}
          to={period.to}
        />
        <ReportLinks current="budget-variance" period={period} />

        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={5} columns={6} />
            </ProjectsCard>
          }
        >
          <BudgetVarianceData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </div>
  )
}
