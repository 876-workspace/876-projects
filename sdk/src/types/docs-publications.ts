import { z } from 'zod'
import { DOCS_SET_KEYS, type DocsSetKey } from '../docs-templates.js'
import { docsVisibilitySchema } from './docs.js'

/**
 * Publication kinds are the doc set keys (D02): `api-reference`,
 * `sdk-reference`, `error-reference` and the other sets.
 */
export const docsPublicationKindSchema = z.enum(DOCS_SET_KEYS)
export type DocsPublicationKind = DocsSetKey

/** Documentation profiles (D04). `stripe` is the default for 876 projects. */
export const DOCS_PROFILES = ['stripe', 'general'] as const
export const docsProfileSchema = z.enum(DOCS_PROFILES)
export type DocsProfile = z.infer<typeof docsProfileSchema>

/** A publication: a named, typed book of pages inside a project (D02). */
export const docsPublicationSchema = z.object({
  object: z.literal('projects.docs-publication'),
  id: z.string(),
  projectId: z.string(),
  kind: docsPublicationKindSchema,
  title: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  /** The SDK package or API service the publication documents, when one. */
  subjectEntityId: z.string().nullable(),
  visibility: docsVisibilitySchema,
  profile: docsProfileSchema,
  position: z.number().int(),
  /** Active pages in the publication, archived pages excluded. */
  pageCount: z.number().int().nonnegative(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DocsPublication = z.infer<typeof docsPublicationSchema>

export const docsPublicationListSchema = z.object({
  object: z.literal('list'),
  data: z.array(docsPublicationSchema),
})
export type DocsPublicationList = z.infer<typeof docsPublicationListSchema>

export type DocsPublicationPageNode = {
  id: string
  key: string
  title: string
  unitKind: string | null
  unitKey: string | null
  navigationOrder: number | null
  children: DocsPublicationPageNode[]
}

export const docsPublicationPageNodeSchema: z.ZodType<DocsPublicationPageNode> =
  z.lazy(() =>
    z.object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      unitKind: z.string().nullable(),
      unitKey: z.string().nullable(),
      navigationOrder: z.number().nullable(),
      children: z.array(docsPublicationPageNodeSchema),
    })
  )

/** A publication with its page tree, ordered by navigation order then key. */
export const docsPublicationDetailSchema = docsPublicationSchema.extend({
  pages: z.array(docsPublicationPageNodeSchema),
})
export type DocsPublicationDetail = z.infer<typeof docsPublicationDetailSchema>

/** Provisioning is idempotent on project, kind and subject entity (D02). */
export const docsProvisionPublicationInputSchema = z.strictObject({
  kind: docsPublicationKindSchema,
  subjectEntityId: z.string().min(1).max(200).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
})
export type DocsProvisionPublicationInput = z.infer<
  typeof docsProvisionPublicationInputSchema
>
