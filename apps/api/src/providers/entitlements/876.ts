import type {
  EntitlementsProvider,
  TeamEntitlementResolver,
} from '@876/projects/providers'
import { appResourceEntitlementsSchema } from '../core/platform/index.js'
import { create876WorkspaceServiceClient } from '../workspace/service.js'
import { getLogger } from '../../platform/logger.js'
import { serviceCredential } from '../identity/876.js'

const log = getLogger('module-access')
let workspace: ReturnType<typeof create876WorkspaceServiceClient> | undefined

function getWorkspace() {
  workspace ??= create876WorkspaceServiceClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, options) =>
      fetch(url, {
        ...options,
        signal: options?.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(10_000)])
          : AbortSignal.timeout(10_000),
      }),
  })
  return workspace
}

/** Service-side commercial resolution uses Core, never caller-attested modules. */
export async function resolveHostedModules(
  organizationId: string,
  verifiedModules?: readonly string[]
): Promise<string[] | null> {
  if (verifiedModules) return productModules(verifiedModules)
  try {
    const client = getWorkspace()
    const subscription = await client.apps.entitlements.retrieve({
      organizationId,
      appSlug: '876-projects',
    })
    if (subscription.error)
      return subscription.error.code === 'subscription/not-found' ? [] : null
    const modules = await client.modules.entitlements.list(
      organizationId,
      subscription.data.app_id
    )
    if (modules.error) return null
    return productModules(modules.data.data.map((module) => module.key))
  } catch (error) {
    log.error(
      {
        errorType:
          error instanceof Error ? error.constructor.name : typeof error,
      },
      'projects-module-resolution-failed'
    )
    return null
  }
}

// Core's persisted grant predates the product Goals migration. This active hosted
// bridge moves with the provider to @876/projects-hosted in M6; product code
// receives only canonical keys and existing commercial rows retain their IDs.
function productModules(keys: readonly string[]): string[] {
  return [...new Set(keys.map((key) => (key === 'milestones' ? 'goals' : key)))]
}

export const resolveHostedTeamEntitlements: TeamEntitlementResolver = async (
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

export const entitlements876: EntitlementsProvider = {
  resolveModules: resolveHostedModules,
  resolveTeamEntitlements: resolveHostedTeamEntitlements,
}
