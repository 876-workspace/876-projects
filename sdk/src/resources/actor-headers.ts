import type { ActorRequestOptions } from '../types.js'

/**
 * Service callers name the acting user and the permissions they hold. Without
 * a user only shared views are readable and none can be created.
 */
export interface ListViewRequestOptions extends ActorRequestOptions {
  actorPermissions?: readonly string[]
}

export function actorHeaders({
  actorUserId,
  actorPermissions,
}: ListViewRequestOptions) {
  if (!actorUserId && !actorPermissions) return {}
  return {
    headers: {
      ...(actorUserId ? { 'x-actor-user-id': actorUserId } : {}),
      ...(actorPermissions
        ? { 'x-actor-permissions': actorPermissions.join(',') }
        : {}),
    },
  }
}
