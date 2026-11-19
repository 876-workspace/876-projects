import { providers } from '../providers/index.js'
import { serviceCredential } from './service-credential.js'

const MEMBER_TTL_MS = 5 * 60_000
const NON_MEMBER_TTL_MS = 30_000
const MAX_ENTRIES = 5_000
const memberCache = new Map<string, { value: boolean; expiresAt: number }>()

/** Test hook: forget cached membership answers. */
export function clearWorkspaceMembershipCache() {
  memberCache.clear()
}

/**
 * Membership lives in Core. Never infer membership from an arbitrary user ID.
 * Answers are cached briefly (members 5 min, non-members 30 s); errors are not.
 */
export async function isWorkspaceMember(
  organizationId: string,
  userId: string
): Promise<boolean | null> {
  const key = `${organizationId}\n${userId}`
  const cached = memberCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.value
  if (cached) memberCache.delete(key)
  const value = await fetchWorkspaceMember(organizationId, userId)
  if (value !== null) {
    if (memberCache.size >= MAX_ENTRIES) {
      const oldest = memberCache.keys().next().value
      if (oldest !== undefined) memberCache.delete(oldest)
    }
    memberCache.set(key, {
      value,
      expiresAt: Date.now() + (value ? MEMBER_TTL_MS : NON_MEMBER_TTL_MS),
    })
  }
  return value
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

/** Resolve administrator status from current Core membership, not request headers. */
export async function isWorkspaceAdmin(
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
