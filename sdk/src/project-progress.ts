import { z } from 'zod'

/**
 * Versioned, serializable Project progress contract.
 *
 * Progress is always derived from canonical records and is never stored as an
 * editable value. Status updates snapshot this exact shape, and Initiative
 * rollups aggregate it, so any breaking change must bump `schemaVersion`.
 * A ratio is `null` when there is nothing to measure: no data is never 0%.
 */
export const PROJECT_PROGRESS_SCHEMA_VERSION = 1 as const

const count = z.number().int().nonnegative()
const ratio = z.number().min(0).max(1).nullable()

export const projectProgressSchema = z.strictObject({
  object: z.literal('projects.project-progress'),
  schemaVersion: z.literal(PROJECT_PROGRESS_SCHEMA_VERSION),
  projectId: z.string(),
  generatedAt: z.number().int(),
  work: z.strictObject({
    /** Issues in scope: every non-deleted Issue except canceled ones. */
    total: count,
    completed: count,
    started: count,
    notStarted: count,
    canceled: count,
    countRatio: ratio,
    estimate: z.strictObject({
      total: z.number().nonnegative(),
      completed: z.number().nonnegative(),
      unestimated: count,
      ratio,
    }),
  }),
  runs: z.strictObject({
    active: count,
    completed: count,
    failed: count,
  }),
  verification: z.strictObject({
    verified: count,
    pending: count,
    failed: count,
    checks: z.strictObject({
      verified: count,
      pending: count,
      failed: count,
      skipped: count,
    }),
    criteria: z.strictObject({
      verified: count,
      pending: count,
      failed: count,
    }),
  }),
  documentation: z.strictObject({
    current: count,
    pending: count,
  }),
})
export type ProjectProgress = z.infer<typeof projectProgressSchema>

export const PROGRESS_DIMENSIONS = [
  'work',
  'runs',
  'verification',
  'documentation',
] as const
export const progressDimensionSchema = z.enum(PROGRESS_DIMENSIONS)
export type ProgressDimension = z.infer<typeof progressDimensionSchema>

/** Buckets a drilldown can filter by, per dimension. */
export const PROGRESS_BUCKETS = {
  work: ['completed', 'started', 'notStarted', 'canceled'],
  runs: ['active', 'completed', 'failed'],
  verification: ['verified', 'pending', 'failed'],
  documentation: ['current', 'pending'],
} as const

export const progressDrilldownItemSchema = z.strictObject({
  kind: z.enum([
    'issue',
    'run',
    'check',
    'acceptance-criterion',
    'reconciliation-obligation',
    'docs-page',
  ]),
  id: z.string(),
  label: z.string(),
  status: z.string(),
  issueId: z.string().nullable(),
  runId: z.string().nullable(),
})
export type ProgressDrilldownItem = z.infer<typeof progressDrilldownItemSchema>

export const projectProgressDrilldownSchema = z.strictObject({
  object: z.literal('projects.project-progress-drilldown'),
  schemaVersion: z.literal(PROJECT_PROGRESS_SCHEMA_VERSION),
  projectId: z.string(),
  dimension: progressDimensionSchema,
  bucket: z.string().nullable(),
  /** Total records in the bucket; equals `items.length` unless `hasMore`. */
  count,
  items: z.array(progressDrilldownItemSchema),
  hasMore: z.boolean(),
})
export type ProjectProgressDrilldown = z.infer<
  typeof projectProgressDrilldownSchema
>

export const projectProgressHistoryPointSchema = z.strictObject({
  /** Start of the UTC day, Unix seconds. */
  date: z.number().int(),
  /** Live Issues created by this day, minus those currently canceled by then. */
  scope: count,
  completed: count,
})
export const projectProgressHistorySchema = z.strictObject({
  object: z.literal('projects.project-progress-history'),
  schemaVersion: z.literal(PROJECT_PROGRESS_SCHEMA_VERSION),
  projectId: z.string(),
  generatedAt: z.number().int().nonnegative(),
  /** Derived from the current Issue cohort, not historical scope snapshots. */
  basis: z.literal('work-progress'),
  points: z.array(projectProgressHistoryPointSchema),
})
export type ProjectProgressHistory = z.infer<
  typeof projectProgressHistorySchema
>
