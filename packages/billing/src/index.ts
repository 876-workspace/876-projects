/** Tenant-scoped client for 876 Billing. */
export { create876Client } from './client'
export type { Client } from './client'
export type { DownloadedFile } from './transport'
export type { DocumentPresentation } from './types/document-template.schema'
export type * from './types'
export type * from './types/customer-account'
export type * from './types/custom-field'
export type * from './types/document-email'
export type * from './types/document-share-link.schema'
export type * from './types/invoice-send-schedule'
export type * from './types/quote-preference'
export type * from './types/sales-receipt'
export type * from './types/sales-order'

export type {
  DocumentSequence,
  DocumentSequenceList,
  DocumentSequenceType,
  DocumentSequenceUpdateParams,
} from './resources/document-sequences'
