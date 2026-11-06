import 'server-only'

import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export type TriageTeamSummary = {
  id: string
  name: string
  key: string
  count: number
}

/** Teams the user can see that have triage on, with their visible item counts. */
export async function getTriageTeams(
  orgId: string,
  userId: string
): Promise<{ teams: TriageTeamSummary[]; actorMembershipId: string | null }> {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId) return { teams: [], actorMembershipId: null }
  const listed = await projects.teams.list(orgId, {}, { actorMembershipId })
  const enabled = (listed.data?.data ?? []).filter(
    (team) => team.status === 'active' && team.triageEnabled
  )
  const teams = await Promise.all(
    enabled.map(async (team) => {
      const counted = await projects.teamTriage.count(orgId, team.id, {
        actorMembershipId,
      })
      return {
        id: team.id,
        name: team.name,
        key: team.key,
        count: counted.data?.count ?? 0,
      }
    })
  )
  return { teams, actorMembershipId }
}
