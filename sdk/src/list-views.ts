import { z } from 'zod'

import { createListSchema } from './list-schema.js'
import {
  resourceKeySchema,
  viewDefinitionSchema,
  type ViewGroup,
  type ViewSort,
} from './views/schemas.js'
import {
  moduleKeyOf,
  type ModuleResourceKey,
} from './views/resources/custom-modules.js'
import { encodeFilterParam, encodeSortParam } from './views/url.js'

export const LIST_VIEW_NAME_MAX = 80
export const listViewVisibilitySchema = z.enum(['private', 'organization'])
export type ListViewVisibility = z.infer<typeof listViewVisibilitySchema>

export const listViewIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
/**
 * Names of views moved from the old saved views may be up to 120 characters
 * long, so reading allows that; new and renamed views stop at 80.
 */
const storedNameSchema = z.string().trim().min(1).max(120)
const nameSchema = z.string().trim().min(1).max(LIST_VIEW_NAME_MAX)
const descriptionSchema = z.string().max(280)
const revisionSchema = z.number().int().min(1)

export const listViewSchema = z.strictObject({
  object: z.literal('projects.list-view'),
  id: listViewIdSchema,
  resourceKey: resourceKeySchema,
  projectId: z.string().nullable(),
  ownerUserId: z.string(),
  ownerName: z.string().nullable(),
  owned: z.boolean(),
  name: storedNameSchema,
  description: descriptionSchema,
  definition: viewDefinitionSchema,
  visibility: listViewVisibilitySchema,
  canEdit: z.boolean(),
  favoriteCount: z.number().int().min(0),
  revision: revisionSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type ListView = z.infer<typeof listViewSchema>

export const listViewListSchema = createListSchema(listViewSchema)

export const createListViewSchema = z.strictObject({
  resource: resourceKeySchema,
  projectId: z.string().trim().min(1).max(160).optional(),
  name: nameSchema,
  description: descriptionSchema.default(''),
  definition: viewDefinitionSchema,
  visibility: listViewVisibilitySchema.default('private'),
})
export type CreateListView = z.input<typeof createListViewSchema>

export const updateListViewSchema = z
  .strictObject({
    expectedRevision: revisionSchema,
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    definition: viewDefinitionSchema.optional(),
    visibility: listViewVisibilitySchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 1, 'Nothing to update.')
export type UpdateListView = z.infer<typeof updateListViewSchema>

export const duplicateListViewSchema = z.strictObject({
  name: nameSchema.optional(),
})
export type DuplicateListView = z.infer<typeof duplicateListViewSchema>

/** Thrown by a list view API call when the view changed since it was read. */
export class SavedViewConflictError extends Error {
  readonly current: ListView
  constructor(current: ListView) {
    super('The view was changed by someone else.')
    this.current = current
    this.name = 'SavedViewConflictError'
  }
}

/** Most standard views one counts call may ask for. */
export const LIST_VIEW_COUNTS_MAX_VIEWS = 20

/** The lists whose rows, counts and fields the API runs from a view. */
export const LIST_VIEW_PATHS = {
  'projects.issues': 'issues',
  'projects.projects': 'projects',
  'projects.goals': 'goals/all',
  'projects.initiatives': 'initiatives',
  'projects.cycles': 'cycles',
  'projects.labels': 'labels',
  'projects.teams': 'teams',
  'projects.task-lists': 'task-lists',
  'projects.updates': 'status-update-feed',
  'projects.runs': 'delivery/runs',
  'projects.plans': 'delivery/plans',
  'projects.execution-reports': 'delivery/reports',
  'projects.decisions': 'delivery/decisions',
  'projects.releases': 'releases',
  'projects.reviews': 'behaviour-changes',
  'projects.verification': 'delivery/verifications',
  'projects.ai-models': 'delivery/ai-models',
  'projects.customers': 'x/customers/customers',
  'projects.engagements': 'x/customers/engagements',
  'projects.client-requests': 'x/customers/requests',
  'projects.approvals': 'x/customers/approvals',
  'projects.agreements': 'x/customers/agreements',
  'projects.customer-documents': 'x/customers/document-register',
  'projects.renewals': 'x/customers/renewals',
  'projects.time-entries': 'time-entries',
  'projects.timesheets': 'timesheets',
  'projects.triage': 'triage',
  'projects.captures': 'captures',
  'projects.notifications': 'notifications',
  'projects.users': 'workspace-users',
  'projects.webhook-deliveries': 'webhook-deliveries',
  'projects.automation-runs': 'automation-runs',
} as const
/** A list with its own page, or the records of one custom module. */
export type ListViewResourceKey =
  keyof typeof LIST_VIEW_PATHS | ModuleResourceKey

/** Where the API serves a list, under its organization. */
export function listViewPath(resource: ListViewResourceKey): string {
  const moduleKey = moduleKeyOf(resource)
  return moduleKey === null
    ? LIST_VIEW_PATHS[resource as keyof typeof LIST_VIEW_PATHS]
    : `custom-module-records/${encodeURIComponent(moduleKey)}`
}

/** Parameters shared by every list that runs a view on the server. */
export interface ResourceViewListParams {
  /** `system:<id>` or `saved:<id>`. */
  view?: string
  /** Extra conditions for a standard view; replaces a saved view's own. */
  filter?: ViewGroup
  sort?: ViewSort
}

/** The record a list belongs to. No filter can widen it. */
export interface ListScope {
  project?: string
  team?: string
  /** The webhook endpoint whose deliveries a list shows. */
  endpoint?: string
  /** The automation rule whose runs a list shows. */
  rule?: string
}

/** The record an Issue list belongs to. */
export interface IssueListScope extends ListScope {
  goalId?: string
  cycleId?: string
  label?: string
}

/** One page of a list: its view, search, size and cursor. */
export interface ResourceViewPageParams extends ResourceViewListParams {
  q?: string
  limit?: number
  startingAfter?: string
  endingBefore?: string
  /** Reads these rows again as they are now, whatever the view asks for. */
  ids?: readonly string[]
  scope?: ListScope
}

export interface ResourceViewCountsParams extends Pick<
  ResourceViewListParams,
  'view' | 'filter'
> {
  /** Limits the counts to one record, like the list itself. */
  scope?: IssueListScope
  q?: string
  /** Views to count, `system:<id>` or `saved:<id>`; all standard when omitted. */
  views?: string[]
  /** Groupable field: returns the count per group value instead. */
  group?: string
}

export const resourceViewCountsSchema = z.object({
  object: z.literal('view_counts'),
  data: z.array(z.object({ view: z.string(), count: z.number().int() })),
})

export const resourceGroupCountsSchema = z.object({
  object: z.literal('group_counts'),
  group: z.string(),
  data: z.array(
    z.object({
      value: z.union([z.string(), z.boolean(), z.null()]),
      count: z.number().int(),
    })
  ),
})

export const resourceCountsSchema = z.union([
  resourceViewCountsSchema,
  resourceGroupCountsSchema,
])
export type ResourceCounts = z.infer<typeof resourceCountsSchema>

export const resourceViewFieldsSchema = z.object({
  object: z.literal('view_fields'),
  data: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      type: z.string(),
      options: z
        .array(z.object({ value: z.string(), label: z.string() }))
        .optional(),
      filterable: z.boolean(),
      group: z.string(),
      groupable: z.boolean().optional(),
      operators: z.array(z.string()).optional(),
    })
  ),
})
export type ResourceViewFields = z.infer<typeof resourceViewFieldsSchema>

/** Record kinds whose names the API searches for a relation filter. */
export const VIEW_OPTION_RECORDS = [
  'project',
  'initiative',
  'goal',
  'cycle',
  'release',
  'task-list',
  'team',
] as const
export const viewOptionRecordSchema = z.enum(VIEW_OPTION_RECORDS)
export type ViewOptionRecord = z.infer<typeof viewOptionRecordSchema>

/** One search of the values a relation filter can take. */
export interface ViewOptionsParams {
  record: ViewOptionRecord
  q?: string
  /** `next_cursor` of the page before. */
  cursor?: string
  /** Names these records instead of searching. */
  ids?: readonly string[]
  /** Keeps the search inside one project. */
  projectId?: string
}

export const viewOptionsSchema = z.object({
  object: z.literal('view_options'),
  data: z.array(z.object({ value: z.string(), label: z.string() })),
  next_cursor: z.string().nullable(),
})
export type ViewOptions = z.infer<typeof viewOptionsSchema>

/** Query string parts for `view`, `filter` and `sort`, as the API reads them. */
export function encodeResourceViewQuery(
  params: ResourceViewListParams
): Record<string, string | undefined> {
  return {
    view: params.view,
    filter: params.filter ? encodeFilterParam(params.filter) : undefined,
    sort: params.sort?.length ? encodeSortParam(params.sort) : undefined,
  }
}
