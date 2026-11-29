import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { DeliveryReportData } from '@/features/reports/components/delivery-report-data'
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

export const metadata: Metadata = { title: 'Delivery' }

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

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Delivery"
        // TODO(guidance): Delivery report subtitle has no copy in guidance/ui-copy.md.
        description="Deployment frequency, lead time, change failure rate and time to restore."
        actions={
          <CsvExportLink
            href={csvExportHref('delivery', { period, projectId, unit })}
            download="delivery-report.csv"
          />
        }
      />

      <div className="flex flex-col gap-5">
        <ReportPeriodNav
          basePath="/reports/delivery"
          from={period.from}
          to={period.to}
        />
        <ReportLinks current="delivery" period={period} />

        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={4} columns={4} />
            </ProjectsCard>
          }
        >
          <DeliveryReportData
            orgId={orgId}
            userId={userId}
            period={period}
            projectId={projectId}
            unit={unit}
          />
        </Suspense>
      </div>
    </div>
  )
}
