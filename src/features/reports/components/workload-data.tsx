import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { WorkloadTable } from './workload-table.js'

export async function WorkloadReportData({
  orgId,
  userId,
  period,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <ProjectsNotice
        title="The workload report could not be loaded"
        description="Your organization Membership could not be verified."
      />
    )

  const result = await projects.reports.workload(orgId, {
    from: period.from,
    to: period.to,
    actorMembershipId,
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
