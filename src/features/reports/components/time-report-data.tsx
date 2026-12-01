import type { ReportPeriod, ReportGroup } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { TimeReportTable } from './time-report-table.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The time report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const result = await projects.reports.time(orgId, {
    groupBy,
    from: period.from,
    to: period.to,
    actorMembershipId,
  })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The time report could not be loaded"
      >
        {result.error?.message ?? 'The time report could not be loaded.'}
      </Callout>
    )

  return <TimeReportTable report={result.data} />
}
