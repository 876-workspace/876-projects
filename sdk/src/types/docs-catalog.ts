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

/** Resource page order (D04): the object, then Create, Retrieve, Update, Delete, List, Search. */
export const DOCS_MENU_OPERATIONS = [
  'object',
  'create',
  'retrieve',
  'update',
  'delete',
  'list',
  'search',
] as const
export const docsMenuOperationSchema = z.enum(DOCS_MENU_OPERATIONS)
export type DocsMenuOperation = z.infer<typeof docsMenuOperationSchema>

export const DOCS_ENDPOINT_AUDIENCES = ['public', 'internal'] as const
export const docsEndpointAudienceSchema = z.enum(DOCS_ENDPOINT_AUDIENCES)
export type DocsEndpointAudience = z.infer<typeof docsEndpointAudienceSchema>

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
      /** Title Case, never all capitals (D06). */
      title: z.string(),
      /** The Product Area above the resource, shown as a heading over its groups (D06). */
      category: z.string().nullable().optional(),
      items: z.array(
        z.object({
          pageId: z.string(),
          pageKey: z.string(),
          title: z.string(),
          /** What the menu shows (D06): sidebarLabel, a computed operation label, or the title. */
          label: z.string().optional(),
          summary: z.string().nullable(),
          /**
           * Generated operation id, error code or tool name; for one of several
           * operations on a written page, `op-<method>-<path slug>` (D07).
           */
          anchor: z.string().nullable(),
          operation: docsMenuOperationSchema.nullable(),
          /** HTTP method of an API reference item; shown on the page, never in the menu. */
          method: z.string().nullable(),
          /** 0 at the top; hand-written child pages indent under their parent. */
          depth: z.number().int(),
          /** Who can call an endpoint (D07): computed when the page does not say. */
          audience: docsEndpointAudienceSchema.nullable().optional(),
          /** Why Maintain should look at this item: no reader label, or a guessed audience. */
          review: z.enum(['label', 'audience']).nullable().optional(),
          /** ISO-8601 timestamp when the page was archived, or null when active; emitted with includeArchived=true. */
          archivedAt: z.iso.datetime({ offset: true }).nullable().optional(),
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
