import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { WorkloadTable } from './workload-table'

export async function WorkloadReportData({
  orgId,
  period,
}: {
  orgId: string
  period: ReportPeriod
}) {
  const result = await projects.reports.workload(orgId, {
    from: period.from,
    to: period.to,
  })

  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The workload report could not be loaded"
        description={
          result.error?.message ?? 'The workload report could not be loaded.'
        }
      />
    )

  return <WorkloadTable report={result.data} />
}
