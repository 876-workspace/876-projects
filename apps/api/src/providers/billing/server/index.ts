import 'server-only'

export { create876BillingServerClient } from './client.js'
export {
  billingDocumentTemplateAssetRequestSchema,
  orchestrateBillingDocumentTemplateAsset,
  withTemplateAsset,
} from './document-template-assets.js'
export type { BillingDocumentTemplateAssetRequest } from './document-template-assets.js'
export type { BillingServerClient } from './client.js'
export {
  EMAIL_ATTACHMENT_CONTENT_TYPES,
  MAX_EMAIL_ATTACHMENT_BYTES,
  MAX_EMAIL_ATTACHMENTS,
  billingDocumentEmailAttachmentRequestSchema,
  orchestrateBillingDocumentEmailAttachment,
} from './document-email-attachments.js'
export type { BillingDocumentEmailAttachmentRequest } from './document-email-attachments.js'
export {
  billingItemMediaUploadRequestSchema,
  orchestrateBillingItemMediaUpload,
} from './item-media.js'
export type {
  BillingItemMediaTarget,
  BillingItemMediaUploadOptions,
  BillingItemMediaUploadRequest,
} from './item-media.js'
export {
  billingPaymentModeImageUploadRequestSchema,
  orchestrateBillingPaymentModeImageUpload,
} from './payment-mode-image.js'
export type {
  BillingPaymentModeImageTarget,
  BillingPaymentModeImageUploadOptions,
  BillingPaymentModeImageUploadRequest,
} from './payment-mode-image.js'
export type {
  BillingServerClientOptions,
  BillingServerCredentials,
  BillingServerRequest,
  BillingServerResult,
} from '@876/projects/shared/billing/types/server'
