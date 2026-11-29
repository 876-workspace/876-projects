import type { RequestOptions, Result } from '../../types.js'
import { z } from 'zod'
import { buildActorHeaders, createListEnvelopeSchema, customersModuleRoot, type ActorRequestOptions, type CustomersListEnvelope } from './customers-schemas.js'
import { agreementUploadSessionSchema, type AgreementUploadSession } from './agreements.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export const deliverableStatusSchema = z.enum(['planned', 'in_progress', 'ready_for_review', 'accepted', 'rejected'])
export type DeliverableStatus = z.infer<typeof deliverableStatusSchema>
export type CreateDeliverableInput = { projectId: string; goalId?: string | null; releaseId?: string | null; name: string; description?: string; targetAt?: number | null; previewUrl?: string | null }
export type UpdateDeliverableInput = Partial<CreateDeliverableInput>
export type ListDeliverablesInput = { engagementId?: string; projectId?: string; goalId?: string; releaseId?: string; status?: DeliverableStatus; limit?: number; offset?: number }
export type DeliverableEvidenceContentType = 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'text/plain' | 'text/markdown' | 'application/zip'
export type DeliverableEvidenceUploadInput = { fileName: string; contentType: DeliverableEvidenceContentType; sizeBytes: number }
export const deliverableEvidenceFileSchema = z.object({
  id: z.string(), status: z.string(), owner_type: z.string(), owner_id: z.string(), original_name: z.string(),
  content_type: z.string(), size_bytes: z.number(), sha256: z.string().nullable().optional(), object_identity: z.string().nullable().optional(),
})
export type DeliverableEvidenceFile = z.infer<typeof deliverableEvidenceFileSchema>
const nullableString = z.string().nullable()
const nullableNumber = z.number().nullable()
export const deliverableSchema = z.object({
  object: z.literal('projects.deliverable'), id: z.string(), tenantId: z.string(), engagementId: z.string(), projectId: z.string(),
  goalId: nullableString, releaseId: nullableString, name: z.string(), description: z.string(), status: deliverableStatusSchema,
  targetAt: nullableNumber, acceptanceApprovalId: nullableString, previewUrl: nullableString, subjectHash: z.string(),
  project: z.object({ id: z.string(), name: z.string(), key: z.string() }).nullable(),
  goal: z.object({ id: z.string(), projectId: z.string(), key: z.string(), name: z.string(), summary: nullableString, description: nullableString, status: z.string(), targetDate: nullableNumber, completedAt: nullableNumber, clientVisible: z.boolean() }).nullable(),
  release: z.object({ id: z.string(), projectId: z.string(), name: z.string(), description: nullableString, status: z.string(), startDate: nullableNumber, releaseDate: nullableNumber, releasedAt: nullableNumber }).nullable(),
  releaseIssues: z.array(z.object({ id: z.string(), projectId: nullableString, number: z.number(), identifier: z.string(), title: z.string(), status: z.string(), typeKey: z.string(), goalId: nullableString, releaseId: nullableString })),
  createdAt: z.number(), updatedAt: z.number(),
})
export type DeliverableDto = z.infer<typeof deliverableSchema>
const listSchema = createListEnvelopeSchema(deliverableSchema)
const root = (org: string) => `${customersModuleRoot(org)}/deliverables`
const path = (org: string, id: string) => `${root(org)}/${encodeURIComponent(id)}`
const engagementPath = (org: string, id: string) => `${customersModuleRoot(org)}/engagements/${encodeURIComponent(id)}/deliverables`

export function createDeliverablesResource(runtime: ProjectsRuntime) {
  return {
    list(org: string, query?: ListDeliverablesInput, options: RequestOptions = {}): Promise<Result<CustomersListEnvelope<DeliverableDto>>> {
      return request(runtime, { method: 'GET', path: root(org), query, signal: options.signal }, listSchema)
    },
    listForEngagement(org: string, engagementId: string, query?: Omit<ListDeliverablesInput, 'engagementId'>, options: RequestOptions = {}): Promise<Result<CustomersListEnvelope<DeliverableDto>>> {
      return request(runtime, { method: 'GET', path: engagementPath(org, engagementId), query, signal: options.signal }, listSchema)
    },
    create(org: string, engagementId: string, input: CreateDeliverableInput, options: RequestOptions = {}): Promise<Result<DeliverableDto>> {
      return request(runtime, { method: 'POST', path: engagementPath(org, engagementId), body: input, signal: options.signal }, deliverableSchema)
    },
    retrieve(org: string, id: string, options: RequestOptions = {}): Promise<Result<DeliverableDto>> {
      return request(runtime, { method: 'GET', path: path(org, id), signal: options.signal }, deliverableSchema)
    },
    update(org: string, id: string, input: UpdateDeliverableInput, options: RequestOptions = {}): Promise<Result<DeliverableDto>> {
      return request(runtime, { method: 'PATCH', path: path(org, id), body: input, signal: options.signal }, deliverableSchema)
    },
    transition(org: string, id: string, input: { status: DeliverableStatus }, options: RequestOptions = {}): Promise<Result<DeliverableDto>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/transition`, body: input, signal: options.signal }, deliverableSchema)
    },
    evidenceUpload(org: string, id: string, input: DeliverableEvidenceUploadInput, options: ActorRequestOptions = {}): Promise<Result<AgreementUploadSession>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/evidence/uploads`, body: input, headers: buildActorHeaders(options), signal: options.signal }, agreementUploadSessionSchema)
    },
    completeEvidence(org: string, id: string, input: { sessionId: string }, options: ActorRequestOptions = {}): Promise<Result<DeliverableEvidenceFile>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/evidence/uploads/complete`, body: input, headers: buildActorHeaders(options), signal: options.signal }, deliverableEvidenceFileSchema)
    },
  }
}
