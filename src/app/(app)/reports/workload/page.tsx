import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { WorkloadReportData } from '@/features/reports/components/workload-data'
import { csvExportHref } from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'Workload' }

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
    <div className="projects-page">
      <ProjectsPageHeader
        title="Workload"
        description="Assigned work and capacity utilisation in the selected period."
        actions={
          <CsvExportLink
            href={csvExportHref('workload', { period })}
            download="workload-report.csv"
          />
        }
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath="/reports/workload"
          from={period.from}
          to={period.to}
        />
        <ReportLinks current="workload" period={period} />

        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={5} columns={6} />
            </ProjectsCard>
          }
        >
          <WorkloadReportData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </div>
  )
}
