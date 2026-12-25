import type { ActorRequestOptions } from '../types.js'

/**
 * Service callers name the acting user and the permissions they hold. Without
 * a user only shared views are readable and none can be created.
 */
export interface ListViewRequestOptions extends ActorRequestOptions {
  actorPermissions?: readonly string[]
  /** The person's organization membership; the Teams list needs it. */
  actorMembershipId?: string
  /** The person's app roles; a custom module may be limited to some. */
  actorRoleKeys?: readonly string[]
}

export function actorHeaders({
  actorUserId,
  actorPermissions,
  actorMembershipId,
  actorRoleKeys,
}: ListViewRequestOptions) {
  if (!actorUserId && !actorPermissions && !actorMembershipId && !actorRoleKeys)
    return {}
  return {
    headers: {
      ...(actorUserId ? { 'x-actor-user-id': actorUserId } : {}),
      ...(actorPermissions
        ? { 'x-actor-permissions': actorPermissions.join(',') }
        : {}),
      ...(actorMembershipId
        ? { 'x-actor-membership-id': actorMembershipId }
        : {}),
      ...(actorRoleKeys ? { 'x-app-role-keys': actorRoleKeys.join(',') } : {}),
    },
  }
}
