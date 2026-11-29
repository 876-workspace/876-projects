import type { TeamFlag } from '@876/projects/teams'
import type { FlagsProvider } from '@876/projects/providers'
import { localIdentityRepository } from '../identity/local.repository.js'

async function evaluateTeamFlags(organizationId: string): Promise<Set<TeamFlag>> {
  if (!(await localIdentityRepository.organization(organizationId))?.active) return new Set()
  return new Set((await localIdentityRepository.flags(organizationId)).map((row) => row.key as TeamFlag))
}
export const flagsLocal: FlagsProvider = { resolveTeamFlags: evaluateTeamFlags, evaluateTeamFlags }
