import { providers } from '../providers/index.js'
import { serviceCredential } from './service-credential.js'

/** Membership lives in Core. Never infer membership from an arbitrary user ID. */
export async function isWorkspaceMember(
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
