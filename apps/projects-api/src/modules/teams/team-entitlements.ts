import { appResourceEntitlementsSchema } from '@876/core/platform'
import { create876WorkspaceServiceClient } from '@876/workspace/service'
import { serviceCredential } from '../../platform/service-credential.js'

/** Implemented by the shared Core billing/entitlement adapter, never local plan data. */
export type TeamEntitlements = { maxTeams: number | null }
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
  const core = create876WorkspaceServiceClient({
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
  if (
    maxTeams !== null &&
    (typeof maxTeams !== 'number' || !Number.isSafeInteger(maxTeams))
  )
    return null
  return { maxTeams }
}
