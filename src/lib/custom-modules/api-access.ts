import 'server-only'

import { resolveAccessContext } from '@/lib/auth/access-context'

import { callerRoleKeys } from './module-access.js'

/**
 * Resolves the caller's role keys from the server-side access context. Route
 * handlers pass these to the owning service; the browser never supplies them.
 */
export async function resolveCallerRoleKeys(
  userId: string,
  orgId: string
): Promise<string[]> {
  const resolution = await resolveAccessContext(userId, orgId)
  if (resolution.status !== 'ok') return []
  return callerRoleKeys(resolution.context.permissions)
}
