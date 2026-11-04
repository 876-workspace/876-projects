/** Tenant-scoped client for 876 Billing. */
export { create876Client } from './client.js'
export type { Client } from './client.js'
export type { DownloadedFile } from './transport.js'
export type { DocumentPresentation } from '@876/projects/shared/billing/types/document-template.schema'
export type * from '@876/projects/shared/billing/types/index'
export type * from '@876/projects/shared/billing/types/customer-account'
export type * from '@876/projects/shared/billing/types/custom-field'
export type * from '@876/projects/shared/billing/types/document-email'
export type * from '@876/projects/shared/billing/types/document-share-link.schema'
export type * from '@876/projects/shared/billing/types/invoice-send-schedule'
export type * from '@876/projects/shared/billing/types/quote-preference'
export type * from '@876/projects/shared/billing/types/sales-receipt'
export type * from '@876/projects/shared/billing/types/sales-order'

export type {
  DocumentSequence,
  DocumentSequenceList,
  DocumentSequenceType,
  DocumentSequenceUpdateParams,
} from './resources/document-sequences.js'
