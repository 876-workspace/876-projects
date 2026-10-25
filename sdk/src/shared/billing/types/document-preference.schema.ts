import { z } from 'zod'

import type { DocumentPreference } from './document-preference.js'
import { listSchema } from './common.schema.js'

/**
 * The schema for a document preference resource.
 */
export const DocumentPreferenceSchema = z.object({
  object: z.literal('document-preference'),
  documentType: z.enum(['quote', 'invoice', 'sales-receipt', 'credit-note']),
  customerNote: z.string().nullable(),
  termsAndConditions: z.string().nullable(),
  updatedAt: z.number().int().nullable(),
}) satisfies z.ZodType<DocumentPreference>

/**
 * The schema for the list of document preferences.
 */
export const DocumentPreferenceListSchema = listSchema(DocumentPreferenceSchema)
