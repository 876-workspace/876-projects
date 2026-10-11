import type { ReportPeriod, ReportGroup } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { TimeReportTable } from './time-report-table'

export async function TimeReportData({
  orgId,
  period,
  groupBy,
}: {
  orgId: string
  period: ReportPeriod
  groupBy: ReportGroup
}) {
  const result = await projects.reports.time(orgId, {
    groupBy,
    from: period.from,
    to: period.to,
  })

  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The time report could not be loaded"
        description={
          result.error?.message ?? 'The time report could not be loaded.'
        }
      />
    )

  return <TimeReportTable report={result.data} />
}
