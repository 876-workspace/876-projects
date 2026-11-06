import { toCursorQuery, type CursorPageParams } from '@876/projects/shared/core/client/index'
import { platformRequest } from '../request.js'
import type { PlatformRuntime } from '../runtime.js'
import type { PlatformList, PlatformMembership } from '@876/projects/shared/core/platform/types'

/** `platform.memberships.*` — org membership reads. */
export function createPlatformMembershipsResource(runtime: PlatformRuntime) {
  return {
    /** Lists memberships, filterable by organization and user. */
    list(
      params: CursorPageParams & {
        organizationId?: string
        userId?: string
      }
    ) {
      return platformRequest<PlatformList<PlatformMembership>>(runtime, {
        method: 'GET',
        path: '/memberships',
        query: {
          ...toCursorQuery(params),
          organization_id: params.organizationId,
          user_id: params.userId,
        },
      })
    },
  }
}
