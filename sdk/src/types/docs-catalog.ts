import { z } from 'zod'

import { DOCS_SET_KEYS } from '../docs-templates.js'

export const docsSetKeySchema = z.enum(DOCS_SET_KEYS)

const docsCatalogSetSchema = z.object({
  key: docsSetKeySchema,
  label: z.string(),
  pageCount: z.number().int(),
  reference: z.boolean(),
})

/** The products a Project has and the doc sets each has (D27). */
export const docsCatalogSchema = z.object({
  object: z.literal('projects.docs-catalog'),
  project: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    description: z.string().nullable(),
  }),
  products: z.array(
    z.object({
      entityId: z.string(),
      key: z.string(),
      name: z.string(),
      kind: z.enum(['application', 'service', 'package']),
      summary: z.string().nullable(),
      overviewPageKey: z.string().nullable(),
      sets: z.array(docsCatalogSetSchema),
    })
  ),
  /** The Project's own pages: what no product owns. */
  projectSets: z.array(docsCatalogSetSchema),
  projectOverviewPageKey: z.string().nullable(),
})
export type DocsCatalog = z.infer<typeof docsCatalogSchema>

export const DOCS_MENU_OPERATIONS = [
  'object',
  'create',
  'retrieve',
  'update',
  'list',
  'delete',
] as const
export const docsMenuOperationSchema = z.enum(DOCS_MENU_OPERATIONS)
export type DocsMenuOperation = z.infer<typeof docsMenuOperationSchema>

/** The menu of one doc set: its groups and items, in reading order. */
export const docsSetMenuSchema = z.object({
  object: z.literal('projects.docs-set'),
  /** Null: the Project's own pages. */
  product: z
    .object({ entityId: z.string(), key: z.string(), name: z.string() })
    .nullable(),
  set: z.object({
    key: docsSetKeySchema,
    label: z.string(),
    reference: z.boolean(),
  }),
  groups: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      items: z.array(
        z.object({
          pageId: z.string(),
          pageKey: z.string(),
          title: z.string(),
          summary: z.string().nullable(),
          /** Generated operation id, error code or tool name. */
          anchor: z.string().nullable(),
          operation: docsMenuOperationSchema.nullable(),
          /** HTTP method of an API reference item. */
          method: z.string().nullable(),
          /** 0 at the top; hand-written child pages indent under their parent. */
          depth: z.number().int(),
        })
      ),
    })
  ),
})
export type DocsSetMenu = z.infer<typeof docsSetMenuSchema>

/** Where a page belongs: its product (null: the Project's own pages) and doc set. */
export const docsPagePlacementSchema = z
  .object({
    product: z
      .object({ entityId: z.string(), key: z.string(), name: z.string() })
      .nullable(),
    set: z.object({
      key: docsSetKeySchema,
      label: z.string(),
      reference: z.boolean(),
    }),
  })
  .nullable()
export type DocsPagePlacement = z.infer<typeof docsPagePlacementSchema>
