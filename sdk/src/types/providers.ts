export interface TeamEntitlements {
  maxTeams: number | null
  groupSync?: boolean
  privateTeams?: boolean
  maxHierarchyDepth?: number | null
  perTeamPolicy?: boolean
  privateTeamspaces?: boolean
}
export type TeamEntitlementResolver = (
  organizationId: string
) => Promise<TeamEntitlements | null>

/** Product decisions only: no plan, price or subscription representation. */
export interface EntitlementsProvider {
  /** Optional grants come only from fresh, verified identity access on the same provider. */
  resolveModules(
    organizationId: string,
    verifiedModules?: readonly string[]
  ): Promise<string[] | null>
  resolveTeamEntitlements: TeamEntitlementResolver
}

/**
 * Provider-contract session shapes shared by identity providers and the
 * host. Hosted implementations type against these public contracts instead
 * of importing application-internal source paths.
 */
export type VerifiedSession = {
  userId: string
  organizationId: string
  realm: string
}

export type SessionAccess = {
  userId: string
  organizationId: string
  appId: string
  modules: string[]
  permissions: string[]
}

export type SessionAccessResult =
  | { status: 'ok'; access: SessionAccess }
  | { status: 'denied' }
  | { status: 'unavailable' }

export type CoreTeamPerson = {
  membershipId: string
  userId: string
  organizationRole: string
  status: string
  memberType: 'member' | 'guest' | 'unknown'
  projectsAccess: boolean
  permissions: string[]
}
