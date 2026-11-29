import type { RequestOptions, Result } from '../../types.js'
import {
  buildActorHeaders,
  clientRequestDetailSchema,
  clientRequestSchema,
  createListEnvelopeSchema,
  customersModuleRoot,
  runTriageAssessmentResultSchema,
  triageContextResultSchema,
  type ActorRequestOptions,
  type AiTriageAssessment,
  type ClientRequestClassification,
  type ClientRequestDetailDto,
  type ClientRequestDisposition,
  type ClientRequestDto,
  type CustomersListEnvelope,
  type RunTriageAssessmentResult,
  type TriageContextResult,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListClientRequestsInput = {
  engagementId?: string
  billingCustomerId?: string
  disposition?: ClientRequestDisposition
  classification?: ClientRequestClassification
  limit?: number
  offset?: number
}

export type ListEngagementRequestsInput = Omit<
  ListClientRequestsInput,
  'engagementId'
>

export type CreateClientRequestInput = {
  billingCustomerId: string
  subject: string
  body: string
  requesterContactId?: string | null
  engagementId?: string | null
  projectId?: string | null
  classification?: ClientRequestClassification
}

export type IntakeCrmRequestInput = {
  crmRequestId: string
  billingCustomerId?: string | null
  engagementId?: string | null
  projectId?: string | null
  classification?: ClientRequestClassification
}

export type UpdateClientRequestInput = {
  subject?: string
  body?: string
  requesterContactId?: string | null
  engagementId?: string | null
  projectId?: string | null
  classification?: ClientRequestClassification
}

export type DecideClientRequestDispositionInput = {
  disposition: ClientRequestDisposition
  duplicateOfId?: string | null
  changeOrderId?: string | null
  engagementId?: string | null
}

export type RunTriageInput = {
  assessment?: AiTriageAssessment
}

const clientRequestListSchema = createListEnvelopeSchema(clientRequestSchema)

function requestsRoot(organizationId: string): string {
  return `${customersModuleRoot(organizationId)}/requests`
}

function requestPath(organizationId: string, requestId: string): string {
  return `${requestsRoot(organizationId)}/${encodeURIComponent(requestId)}`
}

function engagementRequestsPath(
  organizationId: string,
  engagementId: string
): string {
  return `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/requests`
}

/**
 * SDK client resource for Phase 03 client request intake, human disposition,
 * and AI triage context/assessment drafting.
 */
export function createClientRequestsResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      query?: ListClientRequestsInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ClientRequestDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: requestsRoot(organizationId),
          query,
          signal: options.signal,
        },
        clientRequestListSchema
      )
    },

    listForEngagement(
      organizationId: string,
      engagementId: string,
      query?: ListEngagementRequestsInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ClientRequestDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementRequestsPath(organizationId, engagementId),
          query,
          signal: options.signal,
        },
        clientRequestListSchema
      )
    },

    create(
      organizationId: string,
      input: CreateClientRequestInput,
      options: RequestOptions = {}
    ): Promise<Result<ClientRequestDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: requestsRoot(organizationId),
          body: input,
          signal: options.signal,
        },
        clientRequestSchema
      )
    },

    intakeFromCrm(
      organizationId: string,
      input: IntakeCrmRequestInput,
      options: RequestOptions = {}
    ): Promise<Result<ClientRequestDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${requestsRoot(organizationId)}/intake-crm`,
          body: input,
          signal: options.signal,
        },
        clientRequestSchema
      )
    },

    retrieve(
      organizationId: string,
      requestId: string,
      options: RequestOptions = {}
    ): Promise<Result<ClientRequestDetailDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: requestPath(organizationId, requestId),
          signal: options.signal,
        },
        clientRequestDetailSchema
      )
    },

    update(
      organizationId: string,
      requestId: string,
      input: UpdateClientRequestInput,
      options: RequestOptions = {}
    ): Promise<Result<ClientRequestDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: requestPath(organizationId, requestId),
          body: input,
          signal: options.signal,
        },
        clientRequestSchema
      )
    },

    decideDisposition(
      organizationId: string,
      requestId: string,
      input: DecideClientRequestDispositionInput,
      options: ActorRequestOptions = {}
    ): Promise<Result<ClientRequestDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${requestPath(organizationId, requestId)}/disposition`,
          body: input,
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        clientRequestSchema
      )
    },

    getTriageContext(
      organizationId: string,
      requestId: string,
      options: RequestOptions = {}
    ): Promise<Result<TriageContextResult>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${requestPath(organizationId, requestId)}/triage-context`,
          signal: options.signal,
        },
        triageContextResultSchema
      )
    },

    runTriage(
      organizationId: string,
      requestId: string,
      input: RunTriageInput = {},
      options: RequestOptions = {}
    ): Promise<Result<RunTriageAssessmentResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${requestPath(organizationId, requestId)}/triage`,
          body: input,
          signal: options.signal,
        },
        runTriageAssessmentResultSchema
      )
    },
  }
}

export type ClientRequestsResource = ReturnType<
  typeof createClientRequestsResource
>
