import { z } from 'zod'

export const documentShareLinkSchema = z.strictObject({
  object: z.literal('document-share-link'),
  id: z.string(),
  documentType: z.string(),
  resourceId: z.string(),
  expiresAt: z.number().int(),
  revokedAt: z.number().int().nullable(),
  createdAt: z.number().int(),
})
export const createdDocumentShareLinkSchema = documentShareLinkSchema.extend({
  token: z.string(),
})
export const documentShareLinkListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(documentShareLinkSchema),
  has_more: z.boolean(),
  total_count: z.number().int(),
  url: z.string(),
})

export type DocumentShareLink = z.infer<typeof documentShareLinkSchema>
export type CreatedDocumentShareLink = z.infer<
  typeof createdDocumentShareLinkSchema
>
export type DocumentShareLinkList = z.infer<typeof documentShareLinkListSchema>
