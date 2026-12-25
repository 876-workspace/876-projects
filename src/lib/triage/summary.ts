import 'server-only'

import { readAppFrame } from '@/lib/shell/app-frame'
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
  // The shell reads the same request, so the counts are read once.
  const frame = await readAppFrame(orgId, userId)
  return { teams: frame.data?.triageTeams ?? [], actorMembershipId }
}
