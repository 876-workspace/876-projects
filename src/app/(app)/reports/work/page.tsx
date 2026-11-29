import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { WorkReportData } from '@/features/reports/components/work-report-data'
import { csvExportHref } from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'Work report' }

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
    <div className="projects-page">
      <ProjectsPageHeader
        title="Work report"
        description="Completed and overdue work in the selected period."
        actions={
          <CsvExportLink
            href={csvExportHref('work', { period })}
            download="work-report.csv"
          />
        }
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath="/reports/work"
          from={period.from}
          to={period.to}
        />
        <ReportLinks current="work" period={period} />

        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={4} columns={3} />
            </ProjectsCard>
          }
        >
          <WorkReportData orgId={orgId} userId={userId} period={period} />
        </Suspense>
      </div>
    </div>
  )
}
