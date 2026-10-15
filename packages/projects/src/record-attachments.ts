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
/**
 * Inline text window (96 KiB). Text longer than this returns one
 * UTF-8-safe window per call with a resume offset instead of dumping
 * the whole file into model context.
 */
export const RECORD_ATTACHMENT_TEXT_WINDOW_BYTES = 96 * 1024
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

/**
 * Explicit MIME capability table for the `projects.attachment` upload
 * allowlist (see `projects.attachment` in storage-api upload routes).
 * Only `image` and `text` entries render inline for agents; anything
 * else — including future allowlist additions — is `unrenderable`
 * until this table grants it a capability deliberately.
 */
export const ATTACHMENT_CONTENT_TYPE_CAPABILITIES = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'text/plain': 'text',
  'text/csv': 'text',
  'text/markdown': 'text',
  'application/pdf': 'unrenderable',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'unrenderable',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    'unrenderable',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'unrenderable',
  'application/zip': 'unrenderable',
} as const
export type AttachmentContentCapability =
  (typeof ATTACHMENT_CONTENT_TYPE_CAPABILITIES)[keyof typeof ATTACHMENT_CONTENT_TYPE_CAPABILITIES]

export function normalizeAttachmentContentType(contentType: string): string {
  const [mediaType] = contentType.split(';')
  return (mediaType ?? '').trim().toLowerCase()
}

export function attachmentContentCapability(
  contentType: string
): AttachmentContentCapability | null {
  const table = ATTACHMENT_CONTENT_TYPE_CAPABILITIES as Record<
    string,
    AttachmentContentCapability
  >
  return table[normalizeAttachmentContentType(contentType)] ?? null
}

export function isInspectableImageContentType(contentType: string): boolean {
  return attachmentContentCapability(contentType) === 'image'
}

export function isInspectableTextContentType(contentType: string): boolean {
  return attachmentContentCapability(contentType) === 'text'
}

export const attachmentInspectabilitySchema = z.enum([
  'inspectable',
  'unsupported-type',
  'too-large',
  'not-ready',
  'unavailable',
])
export type AttachmentInspectability = z.infer<
  typeof attachmentInspectabilitySchema
>

/**
 * The one shared inspectability decision, used by attachment list
 * serialization, API content retrieval, and MCP inspection alike.
 * Terminal Storage states (failed/deleted) are `unavailable`;
 * in-flight states (pending/uploaded, or anything unrecognized) are
 * `not-ready`; anything over the byte cap is `too-large`; anything
 * outside the capability table is `unsupported-type`. Only
 * `inspectable` rows may have their bytes fetched for inline review.
 */
export function classifyInspectability(
  contentType: string,
  sizeBytes: number,
  status: string
): AttachmentInspectability {
  if (status === 'failed' || status === 'deleted') return 'unavailable'
  if (status !== 'ready') return 'not-ready'
  if (sizeBytes > RECORD_ATTACHMENT_MAX_CONTENT_BYTES) return 'too-large'
  const capability = attachmentContentCapability(contentType)
  if (capability === 'image' || capability === 'text') return 'inspectable'
  return 'unsupported-type'
}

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
  inspectability: attachmentInspectabilitySchema,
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

export const recordAttachmentTruncationReasonSchema = z.enum([
  /** The entry limit cut the page; the cursor resumes the stream. */
  'entry-limit',
  /** The Storage scan hit its request budget; the cursor resumes it. */
  'scan-budget',
  /** The Storage scan hit its deadline; the cursor resumes it. */
  'deadline',
])
export type RecordAttachmentTruncationReason = z.infer<
  typeof recordAttachmentTruncationReasonSchema
>

export const recordAttachmentListEnvelopeSchema = z
  .object({
    attachments: z.array(recordAttachmentSchema),
    commentAttachments: z.array(commentAttachmentGroupSchema),
    truncated: z.boolean(),
    truncationReason: recordAttachmentTruncationReasonSchema.nullable(),
    nextCursor: z.string().nullable(),
    unavailableCount: z.number(),
  })
  .superRefine((value, ctx) => {
    if (value.truncated) {
      if (value.nextCursor === null)
        ctx.addIssue({
          code: 'custom',
          message: 'A truncated attachment list must carry nextCursor.',
          path: ['nextCursor'],
        })
      if (value.truncationReason === null)
        ctx.addIssue({
          code: 'custom',
          message: 'A truncated attachment list must name truncationReason.',
          path: ['truncationReason'],
        })
    } else {
      if (value.nextCursor !== null)
        ctx.addIssue({
          code: 'custom',
          message: 'A complete attachment list must not carry nextCursor.',
          path: ['nextCursor'],
        })
      if (value.truncationReason !== null)
        ctx.addIssue({
          code: 'custom',
          message: 'A complete attachment list must not name truncationReason.',
          path: ['truncationReason'],
        })
    }
  })
export type RecordAttachmentListEnvelope = z.infer<
  typeof recordAttachmentListEnvelopeSchema
>

export type ListRecordAttachmentsQuery = {
  resourceType: RecordAttachmentResourceType
  resourceId: string
  includeComments?: boolean
  /** Maximum attachment entries in this page (default 100, max 100). */
  limit?: number
  /**
   * Opaque resume cursor from a previous truncated response. Bound to
   * the same resource and includeComments value; anything else is
   * rejected as invalid. Comment groups may repeat across pages when
   * one comment's attachments span the boundary — merge by commentId.
   */
  cursor?: string
}

export type ReadRecordAttachmentContentQuery = {
  resourceType: RecordAttachmentResourceType
  resourceId: string
  /**
   * Byte offset for text windows; images ignore it (atomic). Resume
   * with the previous response's nextOffset until it is null.
   */
  offset?: number
}
