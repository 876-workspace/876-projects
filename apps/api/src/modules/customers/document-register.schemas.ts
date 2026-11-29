import { z } from 'zod'

const id = z.string().trim().min(1).max(255)
const title = z.string().trim().min(1).max(200).refine(value => !/-----BEGIN (?:[A-Z ]* )?PRIVATE KEY-----|\b(?:password|token)\s*=/i.test(value) && !/\S{121}/.test(value))
const fields = {
  subjectType: z.enum(['customer', 'engagement', 'project', 'change_order', 'agreement', 'deliverable']),
  subjectId: id,
  docType: id,
  title,
  storageFileId: id.nullable().optional(),
  projectsDocId: id.nullable().optional(),
  vaultPointer: z.string().regex(/^vault:\/\/[a-z0-9][a-z0-9-]*\/[A-Za-z0-9._/-]{1,200}$/).nullable().optional(),
  status: z.enum(['requested', 'received', 'draft', 'approved', 'final']).optional(),
  audience: z.enum(['internal', 'client', 'restricted']).optional(),
  required: z.boolean().optional(),
}
export const createDocumentEntrySchema = z.strictObject(fields)
export const updateDocumentEntrySchema = z.strictObject(fields).partial()
export const listDocumentEntriesSchema = z.strictObject({ subjectType: fields.subjectType, subjectId: id, limit: z.coerce.number().int().min(1).max(200).optional(), offset: z.coerce.number().int().min(0).optional() })
export function validDocumentReferences(input: { docType: string; vaultPointer?: string | null; storageFileId?: string | null; projectsDocId?: string | null }) {
  return input.docType === 'credential'
    ? !!input.vaultPointer && !input.storageFileId && !input.projectsDocId
    : !input.vaultPointer && !(input.storageFileId && input.projectsDocId)
}
