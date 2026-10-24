import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { TimeReportData } from '@/features/reports/components/time-report-data'
import {
  csvExportHref,
  parseReportGroup,
  reportGroupLabel,
  reportHref,
} from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { REPORT_GROUPS } from '@/types/reporting'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata: Metadata = { title: 'Time report' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; groupBy?: string }>
}

const GROUP_LINK_CLASS =
  'focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export default async function TimeReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'time-tracking'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const query = await searchParams
  const period = resolvePeriod(query)
  const groupBy = parseReportGroup(query.groupBy)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Time report"
        description="Billable and non-billable time in the selected period."
        actions={
          <CsvExportLink
            href={csvExportHref('time', { period, groupBy })}
            download="time-report.csv"
          />
        }
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath={`/reports/time?groupBy=${groupBy}`}
          from={period.from}
          to={period.to}
        />
        <ReportLinks current="time" period={period} />

        <nav
          aria-label="Group time by"
          className="flex flex-wrap items-center gap-x-4 gap-y-1"
        >
          <span className="text-fg-muted text-[12.5px]">Group by</span>
          {REPORT_GROUPS.map((group) =>
            group === groupBy ? (
              <span
                key={group}
                aria-current="true"
                className="text-fg text-[12.5px] font-medium"
              >
                {reportGroupLabel(group)}
              </span>
            ) : (
              <Link
                key={group}
                href={reportHref('/reports/time', period, group)}
                className={GROUP_LINK_CLASS}
              >
                {reportGroupLabel(group)}
              </Link>
            )
          )}
        </nav>

        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={5} columns={4} />
            </ProjectsCard>
          }
        >
          <TimeReportData
            orgId={orgId}
            userId={userId}
            period={period}
            groupBy={groupBy}
          />
        </Suspense>
      </div>
    </div>
  )
}
