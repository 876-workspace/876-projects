import type { TeamFlag } from '@876/projects/teams'

export interface FlagsProvider {
  resolveTeamFlags(organizationId: string): Promise<Set<TeamFlag>>
  evaluateTeamFlags(organizationId: string): Promise<Set<TeamFlag>>
}
