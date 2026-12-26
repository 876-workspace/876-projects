import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import { appFrameSchema } from '../types/app-frame.js'

export interface AppFrameRetrieveOptions extends RequestOptions {
  /** The signed-in person: whose notifications and preferences are read. */
  userId: string
  /** Their membership, which decides the Teams they can see. */
  actorMembershipId?: string | null
}

export function createAppFrameResource(runtime: Runtime) {
  return {
    retrieve(organizationId: string, options: AppFrameRetrieveOptions) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/app-frame`,
          query: { userId: options.userId },
          signal: options.signal,
          headers: options.actorMembershipId
            ? { 'x-actor-membership-id': options.actorMembershipId }
            : undefined,
        },
        appFrameSchema
      )
    },
  }
}
