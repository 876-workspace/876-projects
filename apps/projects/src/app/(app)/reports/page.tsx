import type { Metadata } from 'next'
import { Suspense } from 'react'

import { HealthReportData } from '@/features/reports/components/health-report-data'
import { ReportLinks } from '@/features/reports/components/report-links'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { WorkReportData } from '@/features/reports/components/work-report-data'
import { csvExportHref } from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'Reports' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function ReportsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Reports"
        description="Project health and work analytics for the selected period."
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath="/reports"
          from={period.from}
          to={period.to}
        />
        <ReportLinks current={null} period={period} />

        <section
          aria-labelledby="reports-health"
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="reports-health"
              className="text-fg text-[13.5px] font-medium"
            >
              Project health
            </h2>
            <CsvExportLink
              href={csvExportHref('health')}
              download="health-report.csv"
            />
          </div>
          <Suspense
            fallback={
              <ProjectsCard padding={false}>
                <ProjectsTableSkeleton rows={5} columns={5} />
              </ProjectsCard>
            }
          >
            <HealthReportData orgId={orgId} projectHrefBase="/projects" />
          </Suspense>
        </section>

        <section aria-labelledby="reports-work" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="reports-work" className="text-fg text-[13.5px] font-medium">
              Work in this period
            </h2>
            <CsvExportLink
              href={csvExportHref('work', { period })}
              download="work-report.csv"
            />
          </div>
          <Suspense
            fallback={
              <ProjectsCard padding={false}>
                <ProjectsTableSkeleton rows={4} columns={3} />
              </ProjectsCard>
            }
          >
            <WorkReportData orgId={orgId} period={period} />
          </Suspense>
        </section>
      </div>
    </div>
  )
}
