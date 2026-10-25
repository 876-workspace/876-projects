import { appResourceEntitlementsSchema } from '../../providers/identity/876.js'
import { providers } from '../../providers/index.js'
import { serviceCredential } from '../../platform/service-credential.js'

/** Implemented by the shared Core billing/entitlement adapter, never local plan data. */
export type TeamEntitlements = {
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

// An older Core deployment may not expose the new resource contract yet.
// Missing/invalid grants fail closed; existing data stays manageable on downgrade.
export const unavailableTeamEntitlements: TeamEntitlementResolver = async () =>
  null

export const resolveCoreTeamEntitlements: TeamEntitlementResolver = async (
  organizationId
) => {
  const core = providers.identity.createWorkspaceClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
  })
  const result = await core.apps.resourceEntitlements.retrieve({
    organizationId,
    appSlug: '876-projects',
  })
  if (result.error) return null
  const parsed = appResourceEntitlementsSchema.safeParse(result.data)
  if (
    !parsed.success ||
    parsed.data.organization_id !== organizationId ||
    parsed.data.app_slug !== '876-projects'
  )
    return null
  const maxTeams = parsed.data.entitlements['teams.max']
  const rawDepth = parsed.data.entitlements['teams.hierarchyDepth']
  if (
    maxTeams !== null &&
    (typeof maxTeams !== 'number' || !Number.isSafeInteger(maxTeams))
  )
    return null
  if (
    rawDepth !== undefined &&
    rawDepth !== null &&
    (typeof rawDepth !== 'number' ||
      !Number.isSafeInteger(rawDepth) ||
      rawDepth < 0)
  )
    return null
  return {
    maxTeams,
    ...(typeof parsed.data.entitlements['teams.groupSync'] === 'boolean'
      ? { groupSync: parsed.data.entitlements['teams.groupSync'] }
      : {}),
    ...(typeof parsed.data.entitlements['teams.private'] === 'boolean'
      ? { privateTeams: parsed.data.entitlements['teams.private'] }
      : {}),
    ...(rawDepth !== undefined
      ? { maxHierarchyDepth: rawDepth as number | null }
      : {}),
    ...(typeof parsed.data.entitlements['teams.perTeamPolicy'] === 'boolean'
      ? { perTeamPolicy: parsed.data.entitlements['teams.perTeamPolicy'] }
      : {}),
    ...(typeof parsed.data.entitlements['teamspaces.private'] === 'boolean'
      ? { privateTeamspaces: parsed.data.entitlements['teamspaces.private'] }
      : {}),
  }
}
