import { z } from 'zod'

import {
  DOCS_COVERED_CONTRACT_KINDS,
  docsContractCoverageStateSchema,
  docsErrorReferenceEntrySchema,
} from './docs-contract-coverage.js'
import { docsPageDetailSchema } from './docs.js'

/**
 * One contract read on its own (Phase 13): an endpoint, SDK method, SDK
 * resource, type or error code with its coverage state and, when a page is
 * bound to it, that page. An agent reads one entity without loading the
 * whole reference.
 */
export const docsEntityReferenceSchema = z.object({
  object: z.literal('projects.docs-entity-reference'),
  entityKey: z.string(),
  name: z.string(),
  kind: z.enum(DOCS_COVERED_CONTRACT_KINDS),
  publication: z.string(),
  resource: z.string().nullable(),
  state: docsContractCoverageStateSchema,
  pageKey: z.string().nullable(),
  /** The bound page, or null when none exists or the reader cannot see it. */
  page: docsPageDetailSchema.nullable(),
  /** The error reference entry, for an `error` entity. */
  error: docsErrorReferenceEntrySchema.nullable(),
})
export type DocsEntityReference = z.infer<typeof docsEntityReferenceSchema>

export const docsErrorReferenceListSchema = z.object({
  object: z.literal('list'),
  data: z.array(docsErrorReferenceEntrySchema),
})
export type DocsErrorReferenceList = z.infer<
  typeof docsErrorReferenceListSchema
>

/** One error code with its links to the endpoints and SDK methods that raise it. */
export const docsErrorReferenceDetailSchema =
  docsErrorReferenceEntrySchema.extend({
    object: z.literal('projects.docs-error-reference'),
  })
export type DocsErrorReferenceDetail = z.infer<
  typeof docsErrorReferenceDetailSchema
>
