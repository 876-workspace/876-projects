import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectHealthTable } from './project-health-table'

export async function HealthReportData({
  orgId,
  projectHrefBase,
}: {
  orgId: string
  projectHrefBase: string
}) {
  const result = await projects.reports.health(orgId)

  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The health report could not be loaded"
        description={
          result.error?.message ?? 'The health report could not be loaded.'
        }
      />
    )

  return (
    <ProjectHealthTable
      report={result.data}
      projectHrefBase={projectHrefBase}
    />
  )
}
