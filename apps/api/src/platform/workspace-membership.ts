import { clearSharedCacheMemory, sharedCached } from '../http/shared-cache.js'
import { providers } from '../providers/index.js'
import { serviceCredential } from './service-credential.js'

const MEMBERSHIP_TTL_MS = 60_000

/** Test hook: forget cached membership answers. */
export function clearWorkspaceMembershipCache() {
  clearSharedCacheMemory()
}

const notUnavailable = (value: boolean | null): boolean => value !== null

/**
 * Membership lives in Core. Never infer membership from an arbitrary user ID.
 * Answers are cached for 60 s per organization and user, shared across
 * isolates on Workers; an unavailable Core (`null`) is never cached.
 */
export function isWorkspaceMember(
  organizationId: string,
  userId: string
): Promise<boolean | null> {
  return sharedCached(
    'workspace-member',
    `${organizationId}\n${userId}`,
    MEMBERSHIP_TTL_MS,
    () => fetchWorkspaceMember(organizationId, userId),
    notUnavailable
  )
}

async function fetchWorkspaceMember(
  organizationId: string,
  userId: string
): Promise<boolean | null> {
  try {
    const core = providers.identity.createPlatformClient({
      baseUrl: process.env.API_URL,
      credential: serviceCredential(),
      fetch: (url, options) =>
        fetch(url, { ...options, signal: AbortSignal.timeout(10_000) }),
    })
    const result = await core.memberships.list({
      organizationId,
      userId,
      limit: 100,
    })
    if (result.error) return null
    return result.data.data.some(
      (member) =>
        member.organization_id === organizationId &&
        member.user_id === userId &&
        member.status === 'active'
    )
  } catch {
    return null
  }
}

/**
 * Resolve administrator status from current Core membership, not request
 * headers. Cached like {@link isWorkspaceMember}; `null` is never cached.
 */
export function isWorkspaceAdmin(
  organizationId: string,
  userId: string
): Promise<boolean | null> {
  return sharedCached(
    'workspace-admin',
    `${organizationId}\n${userId}`,
    MEMBERSHIP_TTL_MS,
    () => fetchWorkspaceAdmin(organizationId, userId),
    notUnavailable
  )
}

async function fetchWorkspaceAdmin(
  organizationId: string,
  userId: string
): Promise<boolean | null> {
  try {
    const core = providers.identity.createPlatformClient({
      baseUrl: process.env.API_URL,
      credential: serviceCredential(),
      fetch: (url, options) =>
        fetch(url, { ...options, signal: AbortSignal.timeout(10_000) }),
    })
    const result = await core.memberships.list({
      organizationId,
      userId,
      limit: 100,
    })
    if (result.error) return null
    return result.data.data.some(
      (member) =>
        member.organization_id === organizationId &&
        member.user_id === userId &&
        member.status === 'active' &&
        ['admin', 'super_admin', 'super-admin'].includes(member.role)
    )
  } catch {
    return null
  }
}
