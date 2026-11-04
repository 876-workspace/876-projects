import { z } from 'zod'
import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '@876/projects/shared/billing/types/index'

export const DocumentSequenceTypeSchema = z.enum([
  'INVOICE',
  'QUOTE',
  'SALES_RECEIPT',
  'PAYMENT',
  'CREDIT_NOTE',
  'REFUND',
  'EXPENSE',
  'SALES_ORDER',
])
export type DocumentSequenceType = z.infer<typeof DocumentSequenceTypeSchema>
export const DocumentSequenceSchema = z.object({
  object: z.literal('document-sequence'),
  documentType: DocumentSequenceTypeSchema,
  prefix: z.string(),
  nextNumber: z.number().int(),
  preview: z.string(),
})
export type DocumentSequence = z.infer<typeof DocumentSequenceSchema>
export const DocumentSequenceUpdateSchema = z
  .strictObject({
    prefix: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,20}$/)
      .refine((value) => !value.endsWith('-'))
      .optional(),
    nextNumber: z.number().int().min(1).max(999999999).optional(),
  })
  .refine(
    (value) => value.prefix !== undefined || value.nextNumber !== undefined
  )
export type DocumentSequenceUpdateParams = z.infer<
  typeof DocumentSequenceUpdateSchema
>
export const DocumentSequenceListSchema = z.object({
  object: z.literal('list'),
  data: z.array(DocumentSequenceSchema),
  hasMore: z.literal(false),
  totalCount: z.number().int(),
  url: z.string(),
})
export type DocumentSequenceList = z.infer<typeof DocumentSequenceListSchema>

export function createDocumentSequencesResource(runtime: Runtime) {
  return {
    list(options?: RequestOptions) {
      return Request<DocumentSequenceList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/document-sequences',
          signal: options?.signal,
        },
        DocumentSequenceListSchema
      )
    },
    update(
      documentType: DocumentSequenceType,
      params: DocumentSequenceUpdateParams,
      options?: RequestOptions
    ) {
      return Request<DocumentSequence>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/document-sequences/${documentType}`,
          body: params,
          signal: options?.signal,
        },
        DocumentSequenceSchema
      )
    },
  }
}
