import type { RequestOptions, Result } from '../../types.js'
import { z } from 'zod'
import { createListEnvelopeSchema, customersModuleRoot, type CustomersListEnvelope } from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export const documentSubjectTypeSchema = z.enum(['customer', 'engagement', 'project', 'change_order', 'agreement', 'deliverable'])
export const documentStatusSchema = z.enum(['requested', 'received', 'draft', 'approved', 'final'])
export const documentAudienceSchema = z.enum(['internal', 'client', 'restricted'])
export const documentEntrySchema = z.object({
  object: z.literal('projects.document-register-entry'), id: z.string(), tenantId: z.string(),
  subjectType: documentSubjectTypeSchema, subjectId: z.string(), docType: z.string(), title: z.string(),
  storageFileId: z.string().nullable(), projectsDocId: z.string().nullable(), vaultPointer: z.string().nullable(),
  status: documentStatusSchema, audience: documentAudienceSchema, required: z.boolean(), createdAt: z.number(), updatedAt: z.number(),
})
export type DocumentEntryDto = z.infer<typeof documentEntrySchema>
export type CreateDocumentEntryInput = Pick<DocumentEntryDto, 'subjectType' | 'subjectId' | 'docType' | 'title'> & Partial<Pick<DocumentEntryDto, 'storageFileId' | 'projectsDocId' | 'vaultPointer' | 'status' | 'audience' | 'required'>>
export type UpdateDocumentEntryInput = Partial<CreateDocumentEntryInput>
export type ListDocumentEntriesInput = Pick<DocumentEntryDto, 'subjectType' | 'subjectId'> & { limit?: number; offset?: number }
const listSchema = createListEnvelopeSchema(documentEntrySchema)
const deletedSchema = z.object({ id: z.string(), deleted: z.literal(true) })
const root = (org: string) => `${customersModuleRoot(org)}/document-register`
const path = (org: string, id: string) => `${root(org)}/${encodeURIComponent(id)}`

export function createDocumentRegisterResource(runtime: ProjectsRuntime) {
  return {
    list(org: string, query: ListDocumentEntriesInput, options: RequestOptions = {}): Promise<Result<CustomersListEnvelope<DocumentEntryDto>>> {
      return request(runtime, { method: 'GET', path: root(org), query, signal: options.signal }, listSchema)
    },
    create(org: string, input: CreateDocumentEntryInput, options: RequestOptions = {}): Promise<Result<DocumentEntryDto>> {
      return request(runtime, { method: 'POST', path: root(org), body: input, signal: options.signal }, documentEntrySchema)
    },
    retrieve(org: string, id: string, options: RequestOptions = {}): Promise<Result<DocumentEntryDto>> {
      return request(runtime, { method: 'GET', path: path(org, id), signal: options.signal }, documentEntrySchema)
    },
    update(org: string, id: string, input: UpdateDocumentEntryInput, options: RequestOptions = {}): Promise<Result<DocumentEntryDto>> {
      return request(runtime, { method: 'PATCH', path: path(org, id), body: input, signal: options.signal }, documentEntrySchema)
    },
    delete(org: string, id: string, options: RequestOptions = {}): Promise<Result<z.infer<typeof deletedSchema>>> {
      return request(runtime, { method: 'DELETE', path: path(org, id), signal: options.signal }, deletedSchema)
    },
  }
}
