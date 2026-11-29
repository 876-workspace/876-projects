import type { RequestOptions, Result } from '../../types.js'
import { z } from 'zod'
import { buildActorHeaders, createListEnvelopeSchema, customersModuleRoot, type ActorRequestOptions, type CustomersListEnvelope } from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type AgreementType = 'msa' | 'sow' | 'nda' | 'dpa' | 'amendment' | 'maintenance' | 'other'
export type AgreementStatus = 'draft' | 'internal_review' | 'sent' | 'executed' | 'superseded' | 'expired' | 'terminated'
export type CreateAgreementInput = { billingCustomerId: string; engagementId?: string | null; parentAgreementId?: string | null; type: AgreementType; title: string; effectiveAt?: number | null; expiresAt?: number | null; draftDocId?: string | null }
export type UpdateAgreementInput = Partial<Pick<CreateAgreementInput, 'title' | 'effectiveAt' | 'expiresAt' | 'draftDocId'>>
export type AgreementUploadInput = { fileName: string; contentType: 'application/pdf'; sizeBytes: number }

export const agreementSchema = z.object({
  object: z.literal('projects.agreement'), id: z.string(), tenantId: z.string(), number: z.number(),
  billingCustomerId: z.string(), engagementId: z.string().nullable(), parentAgreementId: z.string().nullable(),
  type: z.string(), title: z.string(), status: z.string(), effectiveAt: z.number().nullable(),
  expiresAt: z.number().nullable(), draftDocId: z.string().nullable(), executedFileId: z.string().nullable(),
  executedHash: z.string().nullable(), executedAt: z.number().nullable(), subjectHash: z.string(),
  createdAt: z.number(), updatedAt: z.number(),
})
export type AgreementDto = z.infer<typeof agreementSchema>
export const agreementUploadSessionSchema = z.object({
  object: z.literal('upload_session'), id: z.string(), file_id: z.string(), upload_url: z.string(),
  expires_at: z.number(), method: z.literal('PUT'), upload_body: z.enum(['raw', 'multipart']),
  headers: z.record(z.string(), z.string()),
})
export type AgreementUploadSession = z.infer<typeof agreementUploadSessionSchema>
const listSchema = createListEnvelopeSchema(agreementSchema)
const root = (org: string) => `${customersModuleRoot(org)}/agreements`
const path = (org: string, id: string) => `${root(org)}/${encodeURIComponent(id)}`

export function createAgreementsResource(runtime: ProjectsRuntime) {
  return {
    list(org: string, options: RequestOptions = {}): Promise<Result<CustomersListEnvelope<AgreementDto>>> {
      return request(runtime, { method: 'GET', path: root(org), signal: options.signal }, listSchema)
    },
    create(org: string, input: CreateAgreementInput, options: RequestOptions = {}): Promise<Result<AgreementDto>> {
      return request(runtime, { method: 'POST', path: root(org), body: input, signal: options.signal }, agreementSchema)
    },
    retrieve(org: string, id: string, options: RequestOptions = {}): Promise<Result<AgreementDto>> {
      return request(runtime, { method: 'GET', path: path(org, id), signal: options.signal }, agreementSchema)
    },
    update(org: string, id: string, input: UpdateAgreementInput, options: RequestOptions = {}): Promise<Result<AgreementDto>> {
      return request(runtime, { method: 'PATCH', path: path(org, id), body: input, signal: options.signal }, agreementSchema)
    },
    transition(org: string, id: string, input: { status: AgreementStatus }, options: RequestOptions = {}): Promise<Result<AgreementDto>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/transition`, body: input, signal: options.signal }, agreementSchema)
    },
    upload(org: string, id: string, input: AgreementUploadInput, options: ActorRequestOptions = {}): Promise<Result<AgreementUploadSession>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/upload`, body: input, headers: buildActorHeaders(options), signal: options.signal }, agreementUploadSessionSchema)
    },
    execute(org: string, id: string, input: { sessionId: string }, options: ActorRequestOptions = {}): Promise<Result<AgreementDto>> {
      return request(runtime, { method: 'POST', path: `${path(org, id)}/execute`, body: input, headers: buildActorHeaders(options), signal: options.signal }, agreementSchema)
    },
  }
}
