import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectHealthTable } from './project-health-table.js'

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
      <ProjectsNotice
        title="The health report could not be loaded"
        description="Your organization Membership could not be verified."
      />
    )
  const result = await projects.reports.health(orgId, { actorMembershipId })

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
