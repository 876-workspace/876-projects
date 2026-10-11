import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { WorkReportPanel } from './work-report-panel'

export async function WorkReportData({
  orgId,
  period,
}: {
  orgId: string
  period: ReportPeriod
}) {
  const result = await projects.reports.work(orgId, {
    from: period.from,
    to: period.to,
  })

  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The work report could not be loaded"
        description={
          result.error?.message ?? 'The work report could not be loaded.'
        }
      />
    )

  return <WorkReportPanel report={result.data} />
}
