import type { StorageServiceClient } from '../../storage/service.js'
import { z } from 'zod'
import type { DocumentTemplateOverrides } from '@876/projects/shared/core/lib/document-templates/index'
import type { DocumentTemplate } from '@876/projects/shared/billing/types/document-template'

const targetSchema = z.strictObject({
  templateId: z.string().min(1),
  target: z.enum(['general', 'header', 'footer', 'signature', 'annexure']),
  title: z.string().trim().min(1).max(60).optional(),
})
const startSchema = targetSchema.extend({
  action: z.literal('start'),
  fileName: z.string().trim().min(1).max(1024),
  contentType: z.enum([
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
  ]),
  sizeBytes: z.number().int().positive(),
})
const completeSchema = targetSchema.extend({
  action: z.literal('complete'),
  sessionId: z.string().min(1),
})
export const billingDocumentTemplateAssetRequestSchema = z.discriminatedUnion(
  'action',
  [startSchema, completeSchema]
)
export type BillingDocumentTemplateAssetRequest = z.infer<
  typeof billingDocumentTemplateAssetRequestSchema
>

export function withTemplateAsset(
  template: Pick<DocumentTemplate, 'settings' | 'resolvedSettings'>,
  target: BillingDocumentTemplateAssetRequest['target'],
  fileId: string,
  title?: string
): DocumentTemplateOverrides {
  const settings = structuredClone(template.settings)
  if (target === 'general')
    settings.general = { ...settings.general, backgroundImageFileId: fileId }
  if (target === 'header')
    settings.header = { ...settings.header, backgroundImageFileId: fileId }
  if (target === 'footer')
    settings.footer = { ...settings.footer, backgroundImageFileId: fileId }
  if (target === 'signature')
    settings.otherDetails = {
      ...settings.otherDetails,
      signature: {
        ...template.resolvedSettings.otherDetails.signature,
        imageFileId: fileId,
      },
    }
  if (target === 'annexure') {
    const annexures = [
      ...template.resolvedSettings.otherDetails.annexures,
      { fileId, title: title ?? 'Annexure' },
    ]
    if (annexures.length > 3)
      throw new Error('A template may have at most three annexures.')
    settings.otherDetails = { ...settings.otherDetails, annexures }
  }
  return settings
}

export interface BillingDocumentTemplateAssetStoragePort {
  uploads: Pick<StorageServiceClient['uploads'], 'create' | 'complete'>
  resourceLinks: Pick<StorageServiceClient['resourceLinks'], 'create' | 'list'>
}

export async function orchestrateBillingDocumentTemplateAsset(
  request: BillingDocumentTemplateAssetRequest,
  target: { organizationId: string; userId: string },
  options: {
    storage: BillingDocumentTemplateAssetStoragePort
    attach(fileId: string): Promise<boolean>
  }
) {
  const annexure = request.target === 'annexure'
  const signature = request.target === 'signature'
  const routeKey = annexure
    ? 'billing.documentAnnexure'
    : signature
      ? 'billing.documentSignature'
      : 'billing.documentTemplateImage'
  const purpose = annexure
    ? 'billing_document_annexure'
    : signature
      ? 'billing_document_signature'
      : 'billing_document_template_image'
  const maxBytes = annexure ? 5 * 1024 * 1024 : 2 * 1024 * 1024
  const failure = (message: string, status: 400 | 409 | 502) => ({
    data: null,
    error: message,
    status,
  })
  if (request.action === 'start') {
    if (
      request.sizeBytes > maxBytes ||
      (annexure
        ? request.contentType !== 'application/pdf'
        : request.contentType === 'application/pdf')
    )
      return failure('The file type or size is not allowed.', 400)
    const started = await options.storage.uploads.create({
      route_key: routeKey,
      owner_type: 'organization',
      owner_id: target.organizationId,
      actor_user_id: target.userId,
      source_app_id: '876-billing',
      file_name: request.fileName,
      content_type: request.contentType,
      size_bytes: request.sizeBytes,
    })
    return started.error || !started.data
      ? failure(started.error?.message ?? 'Could not start the upload.', 400)
      : { data: started.data, error: null, status: 201 as const }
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
    file.purpose !== purpose ||
    file.category !== 'attachment' ||
    file.audience !== 'organization' ||
    file.size_bytes > maxBytes ||
    (annexure
      ? file.content_type !== 'application/pdf'
      : !['image/png', 'image/jpeg', 'image/webp'].includes(file.content_type))
  )
    return failure('The completed file did not pass verification.', 409)
  const linkParams = {
    file_id: file.id,
    app_id: '876-billing',
    resource_type: 'document-template',
    resource_id: request.templateId,
    relation: request.target,
    owner_type: 'organization' as const,
    owner_id: target.organizationId,
    actor_user_id: target.userId,
  }
  const caller = {
    sourceAppId: '876-billing',
    actorUserId: target.userId,
    actorOrgId: target.organizationId,
  }
  const linked = await options.storage.resourceLinks.create(linkParams, caller)
  if (linked.error || !linked.data) {
    const listed = await options.storage.resourceLinks.list(
      {
        app_id: '876-billing',
        resource_type: 'document-template',
        resource_id: request.templateId,
        relation: request.target,
      },
      caller
    )
    if (
      listed.error ||
      !listed.data?.data.some((link) => link.file_id === file.id)
    )
      return failure('Could not link the file to the template.', 400)
  }
  if (!(await options.attach(file.id)))
    return failure(
      'The file is ready but could not be attached to the template.',
      502
    )
  return { data: { file }, error: null, status: 200 as const }
}
