import type { RequestOptions, Result } from '../../types.js'
import {
  createListEnvelopeSchema,
  customersModuleRoot,
  engagementCloseReadinessResponseSchema,
  engagementProjectSchema,
  engagementProjectUnlinkSchema,
  engagementSchema,
  type BillingBasis,
  type CustomersListEnvelope,
  type EngagementCloseReadinessResponse,
  type EngagementDto,
  type EngagementProjectDto,
  type EngagementProjectRole,
  type EngagementProjectUnlinkResult,
  type EngagementStatus,
  type EngagementType,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListEngagementsInput = {
  billingCustomerId?: string
  projectId?: string
  status?: EngagementStatus
  type?: EngagementType
  q?: string
  limit?: number
  offset?: number
}

export type CreateEngagementInput = {
  billingCustomerId: string
  billingProjectId?: string | null
  name: string
  type?: EngagementType
  status?: EngagementStatus
  ownerUserId: string
  primaryContactId?: string | null
  startsAt?: number | null
  targetEndAt?: number | null
  warrantyEndsAt?: number | null
  coverageNotes?: string | null
  billingBasis?: BillingBasis
  currency?: string
  projects?: Array<{
    projectId: string
    role?: EngagementProjectRole
  }>
}

export type UpdateEngagementInput = {
  name?: string
  type?: EngagementType
  status?: EngagementStatus
  ownerUserId?: string
  billingProjectId?: string | null
  primaryContactId?: string | null
  startsAt?: number | null
  targetEndAt?: number | null
  completedAt?: number | null
  warrantyEndsAt?: number | null
  coverageNotes?: string | null
  billingBasis?: BillingBasis
  currency?: string
}

export type TransitionEngagementInput = {
  status: EngagementStatus
  billingProjectId?: string
  billingBasis?: BillingBasis
  currency?: string
}

export type LinkEngagementProjectInput = {
  projectId: string
  role?: EngagementProjectRole
}

const engagementListSchema = createListEnvelopeSchema(engagementSchema)
const engagementProjectListSchema = createListEnvelopeSchema(
  engagementProjectSchema
)

function engagementsRoot(organizationId: string) {
  return `${customersModuleRoot(organizationId)}/engagements`
}

function engagementPath(organizationId: string, engagementId: string) {
  return `${engagementsRoot(organizationId)}/${encodeURIComponent(engagementId)}`
}

function engagementProjectsPath(organizationId: string, engagementId: string) {
  return `${engagementPath(organizationId, engagementId)}/projects`
}

/**
 * SDK client resource for engagements, status transitions, and
 * engagement-project links under `/x/customers/engagements`.
 */
export function createEngagementsResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      query?: ListEngagementsInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<EngagementDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementsRoot(organizationId),
          query,
          signal: options.signal,
        },
        engagementListSchema
      )
    },

    create(
      organizationId: string,
      input: CreateEngagementInput,
      options: RequestOptions = {}
    ): Promise<Result<EngagementDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: engagementsRoot(organizationId),
          body: input,
          signal: options.signal,
        },
        engagementSchema
      )
    },

    get(
      organizationId: string,
      engagementId: string,
      options: RequestOptions = {}
    ): Promise<Result<EngagementDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementPath(organizationId, engagementId),
          signal: options.signal,
        },
        engagementSchema
      )
    },

    update(
      organizationId: string,
      engagementId: string,
      input: UpdateEngagementInput,
      options: RequestOptions = {}
    ): Promise<Result<EngagementDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: engagementPath(organizationId, engagementId),
          body: input,
          signal: options.signal,
        },
        engagementSchema
      )
    },

    transition(
      organizationId: string,
      engagementId: string,
      input: TransitionEngagementInput,
      options: RequestOptions = {}
    ): Promise<Result<EngagementDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${engagementPath(organizationId, engagementId)}/transition`,
          body: input,
          signal: options.signal,
        },
        engagementSchema
      )
    },

    getCloseReadiness(
      organizationId: string,
      engagementId: string,
      options: RequestOptions = {}
    ): Promise<Result<EngagementCloseReadinessResponse>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${engagementPath(organizationId, engagementId)}/close-readiness`,
          signal: options.signal,
        },
        engagementCloseReadinessResponseSchema
      )
    },

    listProjects(
      organizationId: string,
      engagementId: string,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<EngagementProjectDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementProjectsPath(organizationId, engagementId),
          signal: options.signal,
        },
        engagementProjectListSchema
      )
    },

    linkProject(
      organizationId: string,
      engagementId: string,
      input: LinkEngagementProjectInput,
      options: RequestOptions = {}
    ): Promise<Result<EngagementProjectDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: engagementProjectsPath(organizationId, engagementId),
          body: input,
          signal: options.signal,
        },
        engagementProjectSchema
      )
    },

    unlinkProject(
      organizationId: string,
      engagementId: string,
      projectId: string,
      options: RequestOptions = {}
    ): Promise<Result<EngagementProjectUnlinkResult>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${engagementProjectsPath(organizationId, engagementId)}/${encodeURIComponent(projectId)}`,
          signal: options.signal,
        },
        engagementProjectUnlinkSchema
      )
    },
  }
}
