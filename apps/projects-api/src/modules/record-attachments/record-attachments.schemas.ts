import { z } from 'zod'

export const recordAttachmentResourceTypeSchema = z.enum([
  'project',
  'milestone',
  'task-list',
  'issue',
  'comment',
])

export type RecordAttachmentResourceTypeInput = z.infer<
  typeof recordAttachmentResourceTypeSchema
>

export const recordAttachmentParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  fileId: z.string().trim().min(1),
})

export const recordAttachmentResourceQuerySchema = z.strictObject({
  resourceType: recordAttachmentResourceTypeSchema,
  resourceId: z.string().trim().min(1),
})

export const listRecordAttachmentsQuerySchema =
  recordAttachmentResourceQuerySchema.extend({
    includeComments: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  })

export const readRecordAttachmentContentQuerySchema =
  recordAttachmentResourceQuerySchema

export type ListRecordAttachmentsQuery = z.infer<
  typeof listRecordAttachmentsQuerySchema
>
export type ListRecordAttachmentsInput = Omit<
  ListRecordAttachmentsQuery,
  'includeComments'
> & { includeComments?: boolean }
export type ReadRecordAttachmentContentQuery = z.infer<
  typeof readRecordAttachmentContentQuerySchema
>
