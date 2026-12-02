import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { DeliveryReportData } from '@/features/reports/components/delivery-report-data'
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

export const metadata: Metadata = { title: 'Delivery' }

const DELIVERY_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Metric' },
  { label: 'Value' },
  { label: 'Samples' },
  { label: 'Period' },
]

type Props = {
  searchParams: Promise<{
    from?: string
    to?: string
    projectId?: string
    unit?: string
  }>
}

export default async function DeliveryReportPage({ searchParams }: Props) {
  await requireAppAccess({
    module: ['reports', 'projects'],
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const resolved = await searchParams
  const period = resolvePeriod(resolved)
  const projectId = resolved.projectId?.trim() || undefined
  const unit = resolved.unit?.trim() || undefined
  const exportHref = csvExportHref('delivery', { period, projectId, unit })
  const description =
    'Deployment frequency, lead time, change failure rate and time to restore.'

  const periodBaseSearch = new URLSearchParams()
  if (projectId) periodBaseSearch.set('projectId', projectId)
  if (unit) periodBaseSearch.set('unit', unit)
  const periodBasePath = periodBaseSearch.toString()
    ? `/reports/delivery?${periodBaseSearch.toString()}`
    : '/reports/delivery'

  const periodNav = (
    <ReportPeriodNav
      basePath={periodBasePath}
      from={period.from}
      to={period.to}
    />
  )
  const subnav = <ReportLinks current="delivery" period={period} />

  return (
    <Page>
      <ReportBreadcrumb current="Delivery" period={period} />
      <Suspense
        fallback={
          <>
            <ResourceToolbar
              title="Delivery"
              description={description}
              controls={
                <>
                  {periodNav}
                  <CsvExportLink
                    href={exportHref}
                    download="delivery-report.csv"
                  />
                </>
              }
            />
            <div className="flex flex-col gap-5">
              {subnav}
              <DataTableSkeleton columns={DELIVERY_SKELETON_COLUMNS} rows={4} />
            </div>
          </>
        }
      >
        <DeliveryReportData
          orgId={orgId}
          userId={userId}
          period={period}
          projectId={projectId}
          unit={unit}
          title="Delivery"
          description={description}
          exportHref={exportHref}
          periodNav={periodNav}
          subnav={subnav}
        />
      </Suspense>
    </Page>
  )
}
