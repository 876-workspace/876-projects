import type {
  DocumentTemplateLayoutKey,
  DocumentTemplateOverrides,
  DocumentTemplateStatus,
  DocumentTemplateType,
} from '../../core/lib/document-templates/index.js'
import type { z } from 'zod'
import type {
  documentTemplateSchema,
  documentTemplateListSchema,
  deletedDocumentTemplateSchema,
  resolvedDocumentTemplateSchema,
  documentTemplateVersionSchema,
  customerDocumentTemplateSchema,
  deletedCustomerDocumentTemplateSchema,
  documentTemplateSelectionSchema,
  documentSnapshotSchema,
  documentSnapshotMetadataSchema,
} from './document-template.schema.js'

export type { DocumentTemplateStatus }

export type DocumentTemplate = z.infer<typeof documentTemplateSchema>
export type ResolvedDocumentTemplate = z.infer<
  typeof resolvedDocumentTemplateSchema
>

export type DocumentTemplateCreateParams = {
  documentType: DocumentTemplateType
  name: string
  layout: DocumentTemplateLayoutKey
  settings?: DocumentTemplateOverrides
  isDefault?: boolean
}

export type DocumentTemplateUpdateParams = {
  name?: string
  layout?: DocumentTemplateLayoutKey
  settings?: DocumentTemplateOverrides
  status?: DocumentTemplateStatus
}
export type DocumentTemplateCloneParams = {
  documentType?: DocumentTemplate['documentType']
  name?: string
}
export type DocumentTemplateListParams = {
  documentType?: DocumentTemplate['documentType']
  status?: DocumentTemplateStatus
}
export type DocumentTemplateList = z.infer<typeof documentTemplateListSchema>
export type DeletedDocumentTemplate = z.infer<
  typeof deletedDocumentTemplateSchema
>
export type DocumentTemplateVersion = z.infer<
  typeof documentTemplateVersionSchema
>
export type CustomerDocumentTemplate = z.infer<
  typeof customerDocumentTemplateSchema
>
export type DeletedCustomerDocumentTemplate = z.infer<
  typeof deletedCustomerDocumentTemplateSchema
>
export type DocumentTemplateSelection = z.infer<
  typeof documentTemplateSelectionSchema
>
export type DocumentSnapshot = z.infer<typeof documentSnapshotSchema>
export type DocumentSnapshotMetadata = z.infer<
  typeof documentSnapshotMetadataSchema
>
export type ResolvedDocumentTemplateParams = {
  documentType: DocumentTemplateType
  templateId?: string
  resourceId?: string
  customerId?: string
}
