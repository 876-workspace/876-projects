import type { RequestOptions, Result } from '../../types.js'
import {
  approvalSchema,
  buildActorHeaders,
  createListEnvelopeSchema,
  customersModuleRoot,
  type ActorRequestOptions,
  type ApprovalDecision,
  type ApprovalDto,
  type ApprovalKind,
  type ApprovalMethod,
  type ApprovalSubjectType,
  type ApprovalTerminalDecision,
  type CustomersListEnvelope,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListApprovalsInput = {
  subjectType?: ApprovalSubjectType
  subjectId?: string
  decision?: ApprovalDecision
  kind?: ApprovalKind
  engagementId?: string
  limit?: number
  offset?: number
  startingAfter?: string
}

export type CreateApprovalInput = {
  subjectType: ApprovalSubjectType
  subjectId: string
  kind: ApprovalKind
  approverContactId?: string | null
  subjectHash?: string
  sessionId?: string
  requestedByUserId?: string
}

export type DecideApprovalInput = {
  decision: ApprovalTerminalDecision
  method: ApprovalMethod
  exceptions?: string | null
  evidenceFileId?: string | null
  approverContactId?: string | null
  approverUserId?: string
}

const approvalListSchema = createListEnvelopeSchema(approvalSchema)

function approvalsRoot(organizationId: string): string {
  return `${customersModuleRoot(organizationId)}/approvals`
}

function approvalPath(organizationId: string, approvalId: string): string {
  return `${approvalsRoot(organizationId)}/${encodeURIComponent(approvalId)}`
}

/**
 * SDK client resource for the unified Phase 03 Approval workflow (D08).
 */
export function createApprovalsResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      query?: ListApprovalsInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ApprovalDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: approvalsRoot(organizationId),
          query,
          signal: options.signal,
        },
        approvalListSchema
      )
    },

    create(
      organizationId: string,
      input: CreateApprovalInput,
      options: ActorRequestOptions = {}
    ): Promise<Result<ApprovalDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: approvalsRoot(organizationId),
          body: input,
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        approvalSchema
      )
    },

    retrieve(
      organizationId: string,
      approvalId: string,
      options: RequestOptions = {}
    ): Promise<Result<ApprovalDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: approvalPath(organizationId, approvalId),
          signal: options.signal,
        },
        approvalSchema
      )
    },

    decide(
      organizationId: string,
      approvalId: string,
      input: DecideApprovalInput,
      options: ActorRequestOptions = {}
    ): Promise<Result<ApprovalDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${approvalPath(organizationId, approvalId)}/decide`,
          body: input,
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        approvalSchema
      )
    },
  }
}

export type ApprovalsResource = ReturnType<typeof createApprovalsResource>
