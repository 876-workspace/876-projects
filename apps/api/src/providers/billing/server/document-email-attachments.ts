import type { StorageServiceClient } from '../../storage/service.js'
import { z } from 'zod'

export const EMAIL_ATTACHMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
] as const

export const MAX_EMAIL_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const MAX_EMAIL_ATTACHMENTS = 5

const startSchema = z.strictObject({
  action: z.literal('start'),
  fileName: z.string().trim().min(1).max(1024),
  contentType: z.enum(EMAIL_ATTACHMENT_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_EMAIL_ATTACHMENT_BYTES),
})

const completeSchema = z.strictObject({
  action: z.literal('complete'),
  sessionId: z.string().min(1),
})

export const billingDocumentEmailAttachmentRequestSchema = z.discriminatedUnion(
  'action',
  [startSchema, completeSchema]
)

export type BillingDocumentEmailAttachmentRequest = z.infer<
  typeof billingDocumentEmailAttachmentRequestSchema
>

export interface BillingDocumentEmailAttachmentStoragePort {
  uploads: Pick<StorageServiceClient['uploads'], 'create' | 'complete'>
}

type OrchestrationResult =
  | { data: unknown; error: null; status: 200 | 201 }
  | { data: null; error: string; status: 400 | 409 | 502 }

function failure(error: string, status: 400 | 409 | 502): OrchestrationResult {
  return { data: null, error, status }
}

function isAllowedContentType(contentType: string): boolean {
  return (EMAIL_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(
    contentType
  )
}

/**
 * Owns Billing's Storage policy for document email attachments while hosts
 * retain auth. Browser bytes never pass here. Mirrors the template-asset
 * upload flow without a template link: start a session on the server-declared
 * route, upload directly to Storage, then complete and verify.
 */
export async function orchestrateBillingDocumentEmailAttachment(
  request: BillingDocumentEmailAttachmentRequest,
  target: { organizationId: string; userId: string },
  options: { storage: BillingDocumentEmailAttachmentStoragePort }
): Promise<OrchestrationResult> {
  if (request.action === 'start') {
    if (
      request.sizeBytes > MAX_EMAIL_ATTACHMENT_BYTES ||
      !isAllowedContentType(request.contentType)
    )
      return failure('The file type or size is not allowed.', 400)
    const started = await options.storage.uploads.create({
      route_key: 'billing.emailAttachment',
      owner_type: 'organization',
      owner_id: target.organizationId,
      actor_user_id: target.userId,
      source_app_id: '876-billing',
      file_name: request.fileName,
      content_type: request.contentType,
      size_bytes: request.sizeBytes,
    })
    if (started.error || !started.data)
      return failure(
        started.error?.message ?? 'Could not start the upload.',
        400
      )
    return { data: started.data, error: null, status: 201 as const }
  }

  const completed = await options.storage.uploads.complete(request.sessionId)
  const file = completed.data
  if (completed.error || !file)
    return failure(
      completed.error?.message ?? 'Could not complete the upload.',
      400
    )
  if (
    file.status !== 'ready' ||
    file.owner_type !== 'organization' ||
    file.owner_id !== target.organizationId ||
    file.purpose !== 'billing_email_attachment' ||
    file.category !== 'attachment' ||
    file.audience !== 'organization' ||
    file.size_bytes > MAX_EMAIL_ATTACHMENT_BYTES ||
    !isAllowedContentType(file.content_type)
  )
    return failure('The completed file did not pass verification.', 409)
  return { data: { file }, error: null, status: 200 as const }
}
