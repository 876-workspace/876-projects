import { z } from 'zod'

/**
 * Record attachment contracts: uploaded files hanging off Projects records.
 *
 * Files live in 876 Storage under the `projects.attachment` upload route
 * (attachment/organization audience; the owning API arbitrates every read).
 * Each attachment is a Storage resource link with the app id below and the
 * `attachment` relation; agents reach metadata and bounded bytes through the
 * Projects API, which verifies tenant and record ownership first. A file URL
 * is never inspected content — fetch bytes through `readContent`.
 */

/** Storage app id asserting record-attachment reads. */
export const RECORD_ATTACHMENT_SOURCE_APP_ID = '876-projects'
/** Storage resource-link relation for record attachments. */
export const RECORD_ATTACHMENT_RELATION = 'attachment'
/** On-demand byte retrieval cap (4 MiB); larger files report too-large. */
export const RECORD_ATTACHMENT_MAX_CONTENT_BYTES = 4 * 1024 * 1024
/** Metadata fan-out cap per list call, including comment attachments. */
export const RECORD_ATTACHMENT_MAX_LIST_ENTRIES = 100

export const recordAttachmentResourceTypeSchema = z.enum([
  'project',
  'milestone',
  'task-list',
  'issue',
  'comment',
])
export type RecordAttachmentResourceType = z.infer<
  typeof recordAttachmentResourceTypeSchema
>

export const recordAttachmentFileStatusSchema = z.enum([
  'pending',
  'uploaded',
  'ready',
  'failed',
  'deleted',
])

export const recordAttachmentSchema = z.object({
  object: z.literal('projects.record-attachment'),
  linkId: z.string(),
  fileId: z.string(),
  resourceType: recordAttachmentResourceTypeSchema,
  resourceId: z.string(),
  name: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  status: recordAttachmentFileStatusSchema,
  addedByUserId: z.string().nullable(),
  createdAt: z.number(),
})
export type RecordAttachment = z.infer<typeof recordAttachmentSchema>

export const recordAttachmentListSchema = z.object({
  object: z.literal('list'),
  data: z.array(recordAttachmentSchema),
  has_more: z.boolean(),
  total_count: z.number().nullable(),
  url: z.string(),
})
export type RecordAttachmentList = z.infer<typeof recordAttachmentListSchema>

export const commentAttachmentGroupSchema = z.object({
  commentId: z.string(),
  attachments: z.array(recordAttachmentSchema),
})
export type CommentAttachmentGroup = z.infer<
  typeof commentAttachmentGroupSchema
>

export const recordAttachmentListEnvelopeSchema = z.object({
  attachments: z.array(recordAttachmentSchema),
  commentAttachments: z.array(commentAttachmentGroupSchema),
  truncated: z.boolean(),
  unavailableCount: z.number(),
})
export type RecordAttachmentListEnvelope = z.infer<
  typeof recordAttachmentListEnvelopeSchema
>

export type ListRecordAttachmentsQuery = {
  resourceType: RecordAttachmentResourceType
  resourceId: string
  includeComments?: boolean
}

export type ReadRecordAttachmentContentQuery = {
  resourceType: RecordAttachmentResourceType
  resourceId: string
}
