import {
  documentTemplateLayoutKeySchema,
  documentTemplateOverridesSchema,
  documentTemplateSettingsSchema,
  documentTemplateStatusSchema,
  documentTemplateTypeSchema,
} from '../../core/lib/document-templates/index.js'
import { brandingSchema } from '../../core/lib/branding/index.js'
import type { TemplatedDocumentData } from '../lib/documents/types.js'
import { z } from 'zod'
import { deletedResourceSchema, listSchema } from './common.schema.js'

export const documentTemplateCreateBodySchema = z.strictObject({
  documentType: documentTemplateTypeSchema,
  name: z.string().trim().min(1).max(80),
  layout: documentTemplateLayoutKeySchema,
  settings: documentTemplateOverridesSchema.optional(),
  isDefault: z.boolean().optional(),
})
export const documentTemplateCloneBodySchema = z.strictObject({
  documentType: documentTemplateTypeSchema.optional(),
  name: z.string().trim().min(1).max(80).optional(),
})
export const documentTemplateUpdateBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  layout: documentTemplateLayoutKeySchema.optional(),
  settings: documentTemplateOverridesSchema.optional(),
  status: documentTemplateStatusSchema.optional(),
})
export const documentTemplateSchema = z.strictObject({
  object: z.literal('document-template'),
  id: z.string().min(1),
  documentType: documentTemplateTypeSchema,
  name: z.string(),
  layout: documentTemplateLayoutKeySchema,
  isDefault: z.boolean(),
  status: documentTemplateStatusSchema,
  currentVersionId: z.string().nullable(),
  settings: documentTemplateOverridesSchema,
  resolvedSettings: documentTemplateSettingsSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export const documentTemplateListSchema = listSchema(documentTemplateSchema)
export const deletedDocumentTemplateSchema =
  deletedResourceSchema('document-template')
export const resolvedDocumentTemplateSchema = z.strictObject({
  object: z.literal('resolved-document-template'),
  documentType: documentTemplateTypeSchema,
  templateId: z.string().nullable(),
  templateVersionId: z.string().nullable(),
  versionNumber: z.number().int().nullable(),
  source: z.enum([
    'explicit',
    'selection',
    'customer',
    'organization-default',
    'system-default',
  ]),
  name: z.string().nullable(),
  layout: documentTemplateLayoutKeySchema,
  settings: documentTemplateSettingsSchema,
  branding: brandingSchema,
})
export const documentTemplateVersionSchema = z.strictObject({
  object: z.literal('document-template-version'),
  id: z.string(),
  templateId: z.string(),
  versionNumber: z.number().int(),
  layout: documentTemplateLayoutKeySchema,
  settings: documentTemplateOverridesSchema,
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
})
export const documentTemplateVersionListSchema = listSchema(
  documentTemplateVersionSchema
)
export const customerDocumentTemplateSchema = z.strictObject({
  object: z.literal('customer-document-template'),
  customerId: z.string(),
  documentType: documentTemplateTypeSchema,
  templateId: z.string(),
  updatedAt: z.number().int(),
})
export const customerDocumentTemplateListSchema = listSchema(
  customerDocumentTemplateSchema
)
export const deletedCustomerDocumentTemplateSchema = z.strictObject({
  object: z.literal('customer-document-template'),
  customerId: z.string(),
  documentType: documentTemplateTypeSchema,
  deleted: z.literal(true),
})
export const documentTemplateSelectionSchema = z.strictObject({
  object: z.literal('document-template-selection'),
  documentType: documentTemplateTypeSchema,
  resourceId: z.string(),
  templateId: z.string().nullable(),
  updatedAt: z.number().int().nullable(),
})
export const documentSnapshotMetadataSchema = z.strictObject({
  object: z.literal('document-snapshot'),
  id: z.string(),
  documentType: documentTemplateTypeSchema,
  resourceId: z.string(),
  revision: z.number().int(),
  templateId: z.string().nullable(),
  templateVersionId: z.string().nullable(),
  layout: documentTemplateLayoutKeySchema,
  presentationSchemaVersion: z.number().int(),
  contentHash: z.string(),
  reason: z.enum(['issued', 'reissued']),
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
})
export const documentSnapshotSchema = documentSnapshotMetadataSchema.extend({
  settings: documentTemplateSettingsSchema,
  branding: brandingSchema,
  presentation: z.json(),
})
export const documentSnapshotListSchema = listSchema(
  documentSnapshotMetadataSchema
)

/**
 * A document ready for the templated document renderer. Billing owns
 * the mapping, so hosts render this as-is; the seller logo is a URL the
 * browser may load.
 */
export const documentPresentationSchema = z.strictObject({
  object: z.literal('document-presentation'),
  documentType: documentTemplateTypeSchema,
  resourceId: z.string(),
  source: z.enum(['snapshot', 'live']),
  snapshotId: z.string().nullable(),
  revision: z.number().int().nullable(),
  templateId: z.string().nullable(),
  templateVersionId: z.string().nullable(),
  layout: documentTemplateLayoutKeySchema,
  settings: documentTemplateSettingsSchema,
  branding: brandingSchema,
  imageUrls: z.record(z.string(), z.string()).optional(),
  presentation: z.custom<TemplatedDocumentData>(
    (value) => typeof value === 'object' && value !== null
  ),
  liveFields: z.array(z.string()),
})
export type DocumentPresentation = z.infer<typeof documentPresentationSchema>
