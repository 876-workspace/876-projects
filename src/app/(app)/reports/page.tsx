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
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Reports' }

const HEALTH_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Health', cell: 'badge' },
  { label: 'Status', cell: 'badge' },
  { label: 'Progress' },
  { label: 'Target date' },
]

const WORK_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Completed' },
  { label: 'Overdue' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string }>
}

export default async function ReportsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'reports', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const period = resolvePeriod(await searchParams)

  return (
    <Page>
      <ResourceToolbar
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

        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Project health
            </CardTitle>
            <CardAction>
              <CsvExportLink
                href={csvExportHref('health')}
                download="health-report.csv"
              />
            </CardAction>
          </CardHeader>
          <CardContent className="px-0">
            <Suspense
              fallback={
                <DataTableSkeleton
                  columns={HEALTH_SKELETON_COLUMNS}
                  card={false}
                />
              }
            >
              <HealthReportData
                orgId={orgId}
                userId={userId}
                projectHrefBase="/projects"
              />
            </Suspense>
          </CardContent>
        </Card>

        <section aria-labelledby="reports-work" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="reports-work" className="text-fg text-small font-medium">
              Work in this period
            </h2>
            <CsvExportLink
              href={csvExportHref('work', { period })}
              download="work-report.csv"
            />
          </div>
          <Suspense
            fallback={
              <DataTableSkeleton columns={WORK_SKELETON_COLUMNS} rows={4} />
            }
          >
            <WorkReportData orgId={orgId} userId={userId} period={period} />
          </Suspense>
        </section>
      </div>
    </Page>
  )
}
