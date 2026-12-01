import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectHealthTable } from './project-health-table.js'
import { Callout } from '@/design-system/data/callout'

export async function HealthReportData({
  orgId,
  userId,
  projectHrefBase,
}: {
  orgId: string
  userId: string
  projectHrefBase: string
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The health report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )
  const result = await projects.reports.health(orgId, { actorMembershipId })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The health report could not be loaded"
      >
        {result.error?.message ?? 'The health report could not be loaded.'}
      </Callout>
    )

  return (
    <ProjectHealthTable
      report={result.data}
      projectHrefBase={projectHrefBase}
    />
  )
}
