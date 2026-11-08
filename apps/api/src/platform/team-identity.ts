import { providers } from '../providers/index.js'
import type { HumanPrincipal, TeamFlag } from '@876/projects/teams'
import { serviceCredential } from './service-credential.js'
import { SessionIdentityUnavailable } from './identity-unavailable.js'

export type { CoreTeamPerson } from '@876/projects/providers'
import type { CoreTeamPerson } from '@876/projects/providers'

/** A deliberately read-only directory read; there is no assignment-write capability here. */
export function coreTeamGet(
  path: string,
  organizationId: string
): Promise<unknown> {
  return providers.identity.coreTeamGet(path, organizationId)
}

export function loadCoreTeamPeople(
  organizationId: string
): Promise<CoreTeamPerson[]> {
  return providers.identity.loadCoreTeamPeople(organizationId)
}
export function teamPrincipal(
  tenantId: string,
  person: CoreTeamPerson
): HumanPrincipal {
  return {
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions,
  }
}
export async function resolveTeamFlags(
  organizationId: string
): Promise<Set<TeamFlag>> {
  return providers.flags.resolveTeamFlags(organizationId)
}
export async function evaluateTeamFlags(
  organizationId: string
): Promise<Set<TeamFlag>> {
  return providers.flags.evaluateTeamFlags(organizationId)
}

/** Used only by the identity audit to distinguish a global User with no org Membership. */
export async function probeCoreUserIds(
  values: readonly string[]
): Promise<string[]> {
  const core = providers.identity.createPlatformClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
  })
  const known: string[] = []
  for (let offset = 0; offset < values.length; offset += 8) {
    const batch = await Promise.all(
      values.slice(offset, offset + 8).map(async (value) => {
        const result = await core.users.retrieve({ id: value })
        if (result.error) {
          if (result.error.code === 'user/not-found') return null
          throw new SessionIdentityUnavailable(
            'Core User resolution is unavailable; identity audit is incomplete.'
          )
        }
        if (result.data.id !== value)
          throw new SessionIdentityUnavailable('Core User identity mismatch.')
        return value
      })
    )
    known.push(...batch.filter((value): value is string => value !== null))
  }
  return known
}
