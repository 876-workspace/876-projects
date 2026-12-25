import { z } from 'zod'

import { createListSchema } from './list-schema.js'

/** Initiative lifecycle. 100% progress never changes it. */
export const INITIATIVE_STATUSES = [
  'proposed',
  'planned',
  'active',
  'completed',
  'canceled',
] as const
export const initiativeStatusSchema = z.enum(INITIATIVE_STATUSES)
export type InitiativeStatus = z.infer<typeof initiativeStatusSchema>

export const INITIATIVE_HEALTHS = [
  'no-signal',
  'on-track',
  'at-risk',
  'off-track',
] as const
export const initiativeHealthSchema = z.enum(INITIATIVE_HEALTHS)

export const INITIATIVE_PRIORITIES = [
  'none',
  'low',
  'medium',
  'high',
  'urgent',
] as const
export const initiativePrioritySchema = z.enum(INITIATIVE_PRIORITIES)

export const INITIATIVE_DATE_PRECISIONS = [
  'year',
  'half',
  'quarter',
  'month',
  'day',
] as const
export const initiativeDatePrecisionSchema = z.enum(INITIATIVE_DATE_PRECISIONS)

/** Maximum Initiative tree depth, root included. */
export const INITIATIVE_MAX_DEPTH = 5 as const

export const initiativeSchema = z.object({
  object: z.literal('projects.initiative'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  slug: z.string(),
  summary: z.string().nullable(),
  description: z.string().nullable(),
  status: initiativeStatusSchema,
  health: initiativeHealthSchema,
  priority: initiativePrioritySchema,
  updateCadence: z
    .enum(['off', 'weekly', 'biweekly', 'monthly'])
    .default('off'),
  updateStale: z.boolean().default(false),
  nextUpdateDue: z.number().nullable().default(null),
  /** Opaque user id; stays readable after the person is deactivated. */
  ownerUserId: z.string().nullable(),
  leadTeamId: z.string().nullable(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  startDatePrecision: initiativeDatePrecisionSchema,
  targetDatePrecision: initiativeDatePrecisionSchema,
  parentInitiativeId: z.string().nullable(),
  position: z.number().int(),
  revision: z.number().int().nonnegative(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Initiative = z.infer<typeof initiativeSchema>
export const initiativeListSchema = createListSchema(initiativeSchema)
export type InitiativeList = z.infer<typeof initiativeListSchema>

/** The Initiative fields a Project view needs. */
export const initiativeSummarySchema = z.object({
  object: z.literal('projects.initiative-summary'),
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  status: initiativeStatusSchema,
  health: initiativeHealthSchema,
  parentInitiativeId: z.string().nullable(),
})
export type InitiativeSummary = z.infer<typeof initiativeSummarySchema>
export const initiativeSummaryListSchema = createListSchema(
  initiativeSummarySchema
)

export const initiativeProjectSchema = z.object({
  object: z.literal('projects.initiative-project'),
  id: z.string(),
  initiativeId: z.string(),
  projectId: z.string(),
  position: z.number().int(),
  createdAt: z.number(),
  project: z.object({
    id: z.string(),
    name: z.string(),
    key: z.string(),
    slug: z.string(),
    status: z.string(),
    health: z.string(),
    priority: z.string(),
    targetDate: z.number().nullable(),
    archivedAt: z.number().nullable(),
  }),
})
export type InitiativeProject = z.infer<typeof initiativeProjectSchema>
export const initiativeProjectListSchema = createListSchema(
  initiativeProjectSchema
)

/** One entry in an Initiative's own activity feed. */
export const initiativeEventSchema = z.object({
  object: z.literal('projects.initiative-event'),
  id: z.string(),
  type: z.string(),
  actorType: z.string(),
  actorId: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  /** Names of the records `from` and `to` point at, on filtered reads. */
  fromName: z.string().nullable().optional(),
  toName: z.string().nullable().optional(),
  createdAt: z.number(),
})
export type InitiativeEvent = z.infer<typeof initiativeEventSchema>
export const initiativeEventListSchema = createListSchema(initiativeEventSchema)

/** Bumped on any breaking change; Updates snapshot this shape. */
export const INITIATIVE_ROLLUP_SCHEMA_VERSION = 1 as const

export const initiativeRollupSchema = z.strictObject({
  object: z.literal('projects.initiative-rollup'),
  schemaVersion: z.literal(INITIATIVE_ROLLUP_SCHEMA_VERSION),
  initiativeId: z.string(),
  generatedAt: z.number().int(),
  /** Initiatives in the rolled-up tree, the root included. */
  initiativeCount: z.number().int().nonnegative(),
  /**
   * Issue-count weighted completion, 0 to 100, over measurable Projects.
   * `null` when nothing is measurable: no data is never 0%.
   */
  percentage: z.number().min(0).max(100).nullable(),
  /** Not canceled and Work has at least one item. */
  measurableProjects: z.number().int().nonnegative(),
  /** Projects whose status is completed. */
  completedProjects: z.number().int().nonnegative(),
  canceledProjects: z.number().int().nonnegative(),
  /** Not canceled and Work has no item yet. */
  unknownProgressProjects: z.number().int().nonnegative(),
  /** Distinct, non-archived Projects across the tree. */
  totalProjects: z.number().int().nonnegative(),
  /** Active Projects by their latest published Update. */
  activeProjectsHealth: z.strictObject({
    onTrack: z.number().int().nonnegative(),
    atRisk: z.number().int().nonnegative(),
    offTrack: z.number().int().nonnegative(),
    noUpdate: z.number().int().nonnegative(),
  }),
  completionRatePerWeek: z.array(
    z.strictObject({
      projectId: z.string(),
      /** Issues completed per week over `windowWeeks`. */
      issuesPerWeek: z.number().nonnegative(),
      windowWeeks: z.number().int().positive(),
    })
  ),
})
export type InitiativeRollup = z.infer<typeof initiativeRollupSchema>
export const initiativeRollupBatchSchema = z.object({
  object: z.literal('list'),
  data: z.array(initiativeRollupSchema),
  has_more: z.boolean(),
  total_count: z.number().nullable(),
  url: z.string(),
})

export interface ListInitiativesQuery {
  status?: InitiativeStatus
  health?: (typeof INITIATIVE_HEALTHS)[number]
  priority?: (typeof INITIATIVE_PRIORITIES)[number]
  ownerUserId?: string
  leadTeamId?: string
  labelId?: string
  projectId?: string
  /** `none` lists root Initiatives. */
  parentInitiativeId?: string
  targetDateFrom?: number
  targetDateTo?: number
  q?: string
  includeArchived?: boolean
  limit?: number
  startingAfter?: string
}

export interface CreateInitiativeInput {
  name: string
  summary?: string | null
  description?: string | null
  status?: InitiativeStatus
  priority?: (typeof INITIATIVE_PRIORITIES)[number]
  ownerUserId?: string | null
  leadTeamId?: string | null
  startDate?: number | null
  targetDate?: number | null
  startDatePrecision?: (typeof INITIATIVE_DATE_PRECISIONS)[number]
  targetDatePrecision?: (typeof INITIATIVE_DATE_PRECISIONS)[number]
  parentInitiativeId?: string | null
  position?: number
}

export interface UpdateInitiativeInput {
  name?: string
  summary?: string | null
  description?: string | null
  status?: InitiativeStatus
  priority?: (typeof INITIATIVE_PRIORITIES)[number]
  ownerUserId?: string | null
  leadTeamId?: string | null
  startDate?: number | null
  targetDate?: number | null
  startDatePrecision?: (typeof INITIATIVE_DATE_PRECISIONS)[number]
  targetDatePrecision?: (typeof INITIATIVE_DATE_PRECISIONS)[number]
  position?: number
  /** Soft archive or restore. Children are not touched. */
  archived?: boolean
  /** Rejected with 409 when the stored revision differs. */
  expectedRevision?: number
}

export interface AttachInitiativeProjectInput {
  projectId: string
  position?: number
}
