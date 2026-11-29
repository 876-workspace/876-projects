import type { RequestOptions, Result } from '../../types.js'
import {
  customersModuleRoot,
  engagementChangelogResponseSchema,
  type EngagementChangelogResponse,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type GetEngagementChangelogInput = {
  projectId?: string
  limit?: number
  offset?: number
}

/**
 * SDK client resource for Phase 07 client changelog entries generated from
 * accepted deliverables.
 */
export function createChangelogResource(runtime: ProjectsRuntime) {
  return {
    getForEngagement(
      organizationId: string,
      engagementId: string,
      query?: GetEngagementChangelogInput,
      options: RequestOptions = {}
    ): Promise<Result<EngagementChangelogResponse>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/changelog`,
          query,
          signal: options.signal,
        },
        engagementChangelogResponseSchema
      )
    },
  }
}

export type ChangelogResource = ReturnType<typeof createChangelogResource>
