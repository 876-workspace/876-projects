import type { ReportPeriod, ReportGroup } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { TimeReportTable } from './time-report-table.js'

export async function TimeReportData({
  orgId,
  userId,
  period,
  groupBy,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
  groupBy: ReportGroup
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <ProjectsNotice
        title="The time report could not be loaded"
        description="Your organization Membership could not be verified."
      />
    )

  const result = await projects.reports.time(orgId, {
    groupBy,
    from: period.from,
    to: period.to,
    actorMembershipId,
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
