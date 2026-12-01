import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { WorkReportPanel } from './work-report-panel.js'
import { Callout } from '@/design-system/data/callout'

export async function WorkReportData({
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
      <Callout
        tone="negative"
        role="alert"
        label="The work report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const result = await projects.reports.work(orgId, {
    from: period.from,
    to: period.to,
    actorMembershipId,
  })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The work report could not be loaded"
      >
        {result.error?.message ?? 'The work report could not be loaded.'}
      </Callout>
    )

  return <WorkReportPanel report={result.data} />
}
