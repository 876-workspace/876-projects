import type { RequestOptions, Result } from '../../types.js'
import {
  createListEnvelopeSchema,
  customersModuleRoot,
  scopeBaselineSchema,
  type CustomersListEnvelope,
  type ScopeBaselineDeliverableSnapshot,
  type ScopeBaselineDto,
  type ScopeBaselineRequirementSnapshot,
  type ScopeBaselineSnapshot,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListScopeBaselinesInput = {
  limit?: number
  offset?: number
}

export type ScopeBaselinePriceReferenceInput = {
  quoteId?: string | null
}

export type CreateScopeBaselineInput = {
  snapshot?: ScopeBaselineSnapshot
  requirementIssueIds?: string[]
  requirements?: ScopeBaselineRequirementSnapshot[]
  deliverables?: ScopeBaselineDeliverableSnapshot[]
  exclusions?: string[]
  assumptions?: string[]
  quoteId?: string | null
  priceReference?: ScopeBaselinePriceReferenceInput
}

export type UpdateScopeBaselineInput = CreateScopeBaselineInput

const scopeBaselineListSchema = createListEnvelopeSchema(scopeBaselineSchema)

function engagementBaselinesPath(
  organizationId: string,
  engagementId: string
): string {
  return `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/baselines`
}

function baselinePath(organizationId: string, baselineId: string): string {
  return `${customersModuleRoot(organizationId)}/baselines/${encodeURIComponent(baselineId)}`
}

/**
 * SDK client resource for Phase 03 ScopeBaselines on engagements.
 */
export function createScopeBaselinesResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      engagementId: string,
      query?: ListScopeBaselinesInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ScopeBaselineDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementBaselinesPath(organizationId, engagementId),
          query,
          signal: options.signal,
        },
        scopeBaselineListSchema
      )
    },

    create(
      organizationId: string,
      engagementId: string,
      input: CreateScopeBaselineInput,
      options: RequestOptions = {}
    ): Promise<Result<ScopeBaselineDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: engagementBaselinesPath(organizationId, engagementId),
          body: input,
          signal: options.signal,
        },
        scopeBaselineSchema
      )
    },

    retrieve(
      organizationId: string,
      baselineId: string,
      options: RequestOptions = {}
    ): Promise<Result<ScopeBaselineDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: baselinePath(organizationId, baselineId),
          signal: options.signal,
        },
        scopeBaselineSchema
      )
    },

    update(
      organizationId: string,
      baselineId: string,
      input: UpdateScopeBaselineInput,
      options: RequestOptions = {}
    ): Promise<Result<ScopeBaselineDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: baselinePath(organizationId, baselineId),
          body: input,
          signal: options.signal,
        },
        scopeBaselineSchema
      )
    },
  }
}

export type ScopeBaselinesResource = ReturnType<
  typeof createScopeBaselinesResource
>
