import type { Metadata } from 'next'
import { Suspense } from 'react'

import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { ReportBreadcrumb } from '@/features/reports/components/report-breadcrumb'
import { ReportLinks } from '@/features/reports/components/report-links'
import { ReportPeriodNav } from '@/features/reports/components/report-period-nav'
import { TimeReportData } from '@/features/reports/components/time-report-data'
import {
  csvExportHref,
  parseReportGroup,
  reportGroupLabel,
} from '@/features/reports/report-query'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { resolvePeriod } from '@/lib/period'
import { REPORT_GROUPS } from '@/types/reporting'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Time report' }

const TIME_REPORT_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Group' },
  { label: 'Billable' },
  { label: 'Non-billable' },
  { label: 'Total' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string; groupBy?: string }>
}

export default async function TimeReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'time-tracking'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const query = await searchParams
  const period = resolvePeriod(query)
  const groupBy = parseReportGroup(query.groupBy)

  const filterFields: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'groupBy',
      label: 'Group by',
      defaultValue: REPORT_GROUPS[0],
      options: REPORT_GROUPS.map((group) => ({
        value: group,
        label: reportGroupLabel(group),
      })),
    },
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    '/reports/time',
    query,
    filterFields,
    { groupBy }
  )

  return (
    <Page>
      <ReportBreadcrumb current="Time report" period={period} />
      <ResourceToolbar
        title="Time report"
        description="Billable and non-billable time in the selected period."
        controls={
          <>
            <UrlFilterMenu
              basePath="/reports/time"
              fields={filterFields}
              values={{ groupBy }}
            />
            <ReportPeriodNav
              basePath={`/reports/time?groupBy=${groupBy}`}
              from={period.from}
              to={period.to}
            />
            <CsvExportLink
              href={csvExportHref('time', { period, groupBy })}
              download="time-report.csv"
            />
          </>
        }
        filters={
          chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined
        }
      />

      <div className="flex flex-col gap-5">
        <ReportLinks current="time" period={period} />

        <Suspense
          fallback={
            <DataTableSkeleton columns={TIME_REPORT_SKELETON_COLUMNS} />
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
    </Page>
  )
}
