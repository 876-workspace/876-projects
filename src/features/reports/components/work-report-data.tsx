import type { ReportPeriod } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { previousPeriodOf } from '../dashboard-metrics'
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

  const prev = previousPeriodOf(period)
  const [result, previousResult] = await Promise.all([
    projects.reports.work(orgId, {
      from: period.from,
      to: period.to,
      actorMembershipId,
    }),
    prev
      ? projects.reports.work(orgId, {
          from: prev.from,
          to: prev.to,
          actorMembershipId,
        })
      : Promise.resolve(null),
  ])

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

  const previousReport =
    previousResult && !previousResult.error && previousResult.data
      ? previousResult.data
      : null

  return (
    <WorkReportPanel report={result.data} previousReport={previousReport} />
  )
}
