import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  DocumentPreferenceListSchema,
  DocumentPreferenceSchema,
  type DocumentPreference,
  type DocumentPreferenceType,
  type DocumentPreferenceUpdateParams,
  type List,
  type RequestOptions,
} from '@876/projects/shared/billing/types/index'

/**
 * `billing.documentPreferences.*` - an organization's default customer note
 * and terms for quotes, invoices, sales receipts, and credit notes.
 */
export function createDocumentPreferencesResource(runtime: Runtime) {
  return {
    list(options?: RequestOptions) {
      return Request<List<DocumentPreference>>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/document-preferences',
          signal: options?.signal,
        },
        DocumentPreferenceListSchema
      )
    },
    update(
      documentType: DocumentPreferenceType,
      params: DocumentPreferenceUpdateParams,
      options?: RequestOptions
    ) {
      return Request<DocumentPreference>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/document-preferences/${encodeURIComponent(documentType)}`,
          body: params,
          signal: options?.signal,
        },
        DocumentPreferenceSchema
      )
    },
  }
}
