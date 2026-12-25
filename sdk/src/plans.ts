import { z } from 'zod'
import { createListSchema } from './list-schema.js'
import {
  PLAN_ARTIFACT_MAX_FALLBACK_BYTES,
  PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  PLAN_ARTIFACT_MAX_SUMMARY_CHARS,
} from './plan-artifacts.js'
import { RICHDOC_BLOCK_TYPES } from './richdoc/schema.js'
import { projectsWebOrigin } from './shared/projects-origins.js'
import { SOFTWARE_ENTITY_KINDS, SOFTWARE_PROFILES } from './types/software.js'
import { issuePrioritySchema } from './types.js'
import { exhibitCatalog } from './exhibits/catalog.js'

export const PLAN_DOCUMENT_KINDS = [
  'runbook',
  'guidance',
  'research',
  'verification',
  'reference',
  'other',
] as const
export type PlanDocumentKind = (typeof PLAN_DOCUMENT_KINDS)[number]
export const PLAN_DOCUMENT_MAX_BYTES = 512 * 1024
export const PLAN_DOCUMENT_MAX_COUNT = 200
export const planDocumentSummarySchema = z.object({
  id: z.string(),
  planId: z.string(),
  kind: z.enum(PLAN_DOCUMENT_KINDS),
  path: z.string(),
  title: z.string(),
  byteSize: z.number().int().nonnegative(),
  updatedAt: z.number().int(),
})
export const planDocumentSchema = planDocumentSummarySchema.extend({
  body: z.string(),
})

export const PLAN_PAGE_KINDS = ['plan', 'issue-plan'] as const
export const planPageKindSchema = z.enum(PLAN_PAGE_KINDS)

export const planPageSchema = z.object({
  object: z.literal('projects.plan-page'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  currentRevisionId: z.string().nullable().optional(),
  issueId: z.string().nullable(),
  runId: z.string().nullable(),
  kind: planPageKindSchema.nullable(),
  planStanding: z.enum(['current', 'previous']).nullable().optional(),
  linkRole: z.string().nullable().optional(),
  planStatus: z
    .enum(['draft', 'active', 'superseded', 'completed'])
    .nullable()
    .default(null),
  planSourceRef: z.string().nullable().default(null),
  planSummary: z.string().nullable().default(null),
  revisionCount: z.number(),
  authorUserId: z.string().nullable().default(null),
  authorExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PlanPage = z.infer<typeof planPageSchema>
export const planPageSummarySchema = planPageSchema.omit({
  body: true,
  content: true,
  contentFormat: true,
  contentSchemaVersion: true,
  revisionCount: true,
  authorUserId: true,
  authorExecutionId: true,
})
export type PlanPageSummary = z.infer<typeof planPageSummarySchema>
export const planPageSummaryListSchema = createListSchema(planPageSummarySchema)
export type PlanPageSummaryList = z.infer<typeof planPageSummaryListSchema>

export const planRevisionSchema = z.object({
  object: z.literal('projects.plan-revision'),
  id: z.string(),
  planId: z.string(),
  title: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
})
export type PlanRevision = z.infer<typeof planRevisionSchema>
export const planRevisionListSchema = createListSchema(planRevisionSchema)
export type PlanRevisionList = z.infer<typeof planRevisionListSchema>

export interface ListPlanSummariesQuery {
  issueId?: string
  runId?: string
  limit?: number
  startingAfter?: string
}

export const planKindSchema = z.enum([
  'exploration',
  'project',
  'goal-plan',
  'implementation',
])
export const planStatusSchema = z.enum([
  'draft',
  'active',
  'superseded',
  'completed',
])
export const documentLinkSchema = z.strictObject({
  targetType: z.enum([
    'project',
    'goal',
    'issue',
    'run',
    'software-entity',
    'capture',
  ]),
  targetId: z.string().trim().min(1).max(200),
  relation: z.enum([
    'context',
    'plans',
    'implements',
    'documents',
    'explains',
    'originated-from',
    'primary_plan',
    'supporting',
    'design',
    'research',
    'reference',
    'generated_reference',
  ]),
})
export const planLinksSchema = z
  .array(documentLinkSchema)
  .max(100)
  .superRefine((links, ctx) => {
    const keys = new Set<string>()
    links.forEach((link, index) => {
      const key = JSON.stringify([
        link.targetType,
        link.targetId,
        link.relation,
      ])
      if (keys.has(key))
        ctx.addIssue({
          code: 'custom',
          message: 'Duplicate document association.',
          path: [index],
        })
      keys.add(key)
    })
  })
const authorFields = {
  authorUserId: z.string().trim().min(1).optional(),
  authorExecutionId: z.string().trim().min(1).optional(),
}
export const planContentFormatSchema = z.enum(['markdown', 'richdoc'])
export const planDryRunSchema = z.object({
  valid: z.boolean(),
  issues: z.array(z.unknown()),
  content: z.unknown().optional(),
})
export type PlanDryRun = z.infer<typeof planDryRunSchema>
const richContentFields = {
  contentFormat: planContentFormatSchema.optional(),
  content: z.unknown().optional(),
  source: z.string().min(1).max(100000).optional(),
  dryRun: z.boolean().optional(),
}
const concurrencyFields = {
  expectedRevisionId: z.string().trim().min(1).optional(),
}
export const planContentPatchSchema = z
  .array(
    z.discriminatedUnion('op', [
      z.strictObject({
        op: z.literal('insert'),
        after: z.string().min(1).optional(),
        block: z.unknown(),
      }),
      z.strictObject({
        op: z.literal('replace'),
        blockId: z.string().min(1),
        block: z.unknown(),
      }),
      z.strictObject({ op: z.literal('remove'), blockId: z.string().min(1) }),
    ])
  )
  .max(200)
const editableFields = {
  title: z.string().trim().min(1).max(300),
  body: z.string().trim().max(100000),
  kind: planKindSchema.exclude(['implementation']),
  status: planStatusSchema,
  summary: z.string().max(5000).nullable(),
}
export const planCreateSchema = z.strictObject({
  ...editableFields,
  body: editableFields.body.optional(),
  kind: editableFields.kind.default('exploration'),
  status: planStatusSchema.default('draft'),
  summary: editableFields.summary.optional(),
  associations: planLinksSchema.default([]),
  ...authorFields,
  ...richContentFields,
})
export const planUpdateSchema = z
  .strictObject({
    title: editableFields.title.optional(),
    body: editableFields.body.optional(),
    kind: editableFields.kind.optional(),
    status: planStatusSchema.optional(),
    summary: editableFields.summary.optional(),
    ...authorFields,
    ...richContentFields,
    contentPatch: planContentPatchSchema.optional(),
    ...concurrencyFields,
  })
  .refine(
    (value) =>
      [
        'title',
        'body',
        'content',
        'source',
        'contentPatch',
        'kind',
        'status',
        'summary',
      ].some((key) => key in value),
    { message: 'Provide a plan change.' }
  )
export const plansQuerySchema = z.strictObject({
  goalId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Optional existing Goal ID; filter linked plans before pagination.'
    ),
  status: planStatusSchema
    .optional()
    .describe('Optional lifecycle filter; never an execution approval gate.'),
  kind: planKindSchema.optional().describe('Optional Plan kind filter.'),
  q: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe(
      'Optional case-insensitive search over plan titles and summaries.'
    ),
  folder: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Only the Plan imported from this plan folder.'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe('Maximum summaries to return, from 1 to 100.'),
  starting_after: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Last page ID from the previous result.'),
})
export const planSummarySchema = z.object({
  object: z.literal('projects.plan'),
  id: z.string(),
  projectId: z.string(),
  slug: z.string().optional(),
  sourceFolder: z.string().nullable().optional(),
  title: z.string(),
  kind: planKindSchema,
  status: planStatusSchema,
  summary: z.string().nullable(),
  format: planContentFormatSchema,
  webUrl: z.string(),
  updatedAt: z.number().int(),
  currentRevision: z.number().int().nonnegative(),
})
export const planSchema = planSummarySchema.extend({
  missingSections: z.array(z.string()).optional(),
  page: planPageSchema,
  associations: z.array(
    documentLinkSchema.extend({ title: z.string().nullable().optional() })
  ),
  pinnedRuns: z.array(
    z.object({ id: z.string(), planRevisionId: z.string().nullable() })
  ),
})
export const planListSchema = createListSchema(planSummarySchema)
export const planExportFormatSchema = z.enum([
  'markdown',
  'static-html',
  'self-contained-html',
])
export type PlanExportFormat = z.infer<typeof planExportFormatSchema>
export const planExportOptionsSchema = z
  .strictObject({
    format: planExportFormatSchema.optional(),
    revisionId: z.string().trim().min(1).optional(),
  })
  .describe('Export profile and optional exact revision.')
export type PlanExportOptions = z.infer<typeof planExportOptionsSchema>
const planExportLossSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  line: z.number().int().positive().optional(),
  snippet: z.string().max(240).optional(),
  blockId: z.string().optional(),
  blockType: z.string().optional(),
})
const planExportExternalRefSchema = z.object({
  url: z.string().max(2048),
  reason: z.string(),
})
export const planExportSchema = z.object({
  object: z.literal('projects.plan-export'),
  format: planExportFormatSchema,
  contentType: z.enum([
    'text/markdown; charset=utf-8',
    'text/html; charset=utf-8',
  ]),
  sourceFormat: planContentFormatSchema,
  converterVersion: z.string().min(1),
  title: z.string(),
  body: z.string(),
  webUrl: z.string(),
  revisionId: z.string(),
  exportedAt: z.number().int(),
  /** True only when no network fetch is needed to render the file. */
  selfContained: z.boolean().optional(),
  externalRefs: z.array(planExportExternalRefSchema).optional(),
  assetsEmbedded: z
    .object({ count: z.number().int(), bytes: z.number().int() })
    .optional(),
  losses: z.array(planExportLossSchema).optional(),
})
export type PlanExport = z.infer<typeof planExportSchema>
export const planningCapabilities = {
  exhibits: Object.values(exhibitCatalog).map(
    ({ id, version, carrier, summary }) => ({ id, version, carrier, summary })
  ),
  supportedDocumentFormats: ['markdown', 'richdoc'],
  exportFormats: ['markdown', 'static-html', 'self-contained-html'],
  exportAssetBudgets: {
    perAssetBytes: 524288,
    totalBytes: 2097152,
    maxAssets: 20,
  },
  artifactBounds: {
    maxSourceBytes: PLAN_ARTIFACT_MAX_SOURCE_BYTES,
    maxFallbackBytes: PLAN_ARTIFACT_MAX_FALLBACK_BYTES,
    maxSummaryChars: PLAN_ARTIFACT_MAX_SUMMARY_CHARS,
  },
  supportedBlocks: RICHDOC_BLOCK_TYPES,
  interactiveHtml: true,
  maxInteractiveArtifactBytes: PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  planUrlsSupported: true,
  richComments: true,
  softwareEntities: {
    read: true,
    write: true,
    kinds: SOFTWARE_ENTITY_KINDS,
    profiles: SOFTWARE_PROFILES,
  },
  codeReferences: true,
  changeTour: true,
  associationTargets: {
    readable: ['project', 'goal', 'issue', 'run', 'capture', 'software-entity'],
    writable: ['project', 'goal', 'issue', 'run', 'capture', 'software-entity'],
  },
} as const
export type DocumentLink = z.infer<typeof documentLinkSchema>
export type CreatePlanInput = z.input<typeof planCreateSchema>
export type UpdatePlanInput = z.input<typeof planUpdateSchema>
export type PlansQuery = z.infer<typeof plansQuerySchema>
export type Plan = z.infer<typeof planSchema>
export type PlanSummary = z.infer<typeof planSummarySchema>
export const planWorkSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create-issues'),
    items: z
      .array(
        z.strictObject({
          title: z.string().trim().min(1).max(300),
          typeKey: z.string().trim().min(1).optional(),
          description: z.string().trim().nullable().optional(),
          priority: issuePrioritySchema.optional(),
        })
      )
      .min(1)
      .max(20),
    goalId: z.string().trim().min(1).nullable().optional(),
    parentIssueId: z.string().trim().min(1).nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('create-goal'),
    key: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    ownerUserId: z.string().trim().min(1).nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('plan'),
    issueId: z.string().trim().min(1),
  }),
])
export type PlanWorkInput = z.infer<typeof planWorkSchema>

export function planWebUrl(
  projectId: string,
  planId: string,
  origin = projectsWebOrigin()
) {
  return `${origin.replace(/\/+$/, '')}/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
}

const REDUNDANT_PLAN_PREFIX = /^plans?\s*[-–—:.|]\s+/i
const REDUNDANT_PLAN_SUFFIX = /\s*[-–—:.|]\s*plans?$/i

// Agent-facing plan writes carry subject-only titles: the UI already renders
// kind badges and section headers, so an "Plan" affix is
// definitionally redundant. Only the exact affix with a separator is stripped;
// genuine subject words, bare kind names, and empty results are preserved.
export function normalizePlanTitle(title: string): string {
  const trimmed = title.trim()
  let normalized = trimmed
  for (let round = 0; round < 3; round += 1) {
    const next = normalized
      .replace(REDUNDANT_PLAN_PREFIX, '')
      .replace(REDUNDANT_PLAN_SUFFIX, '')
      .trim()
    if (next === normalized) break
    normalized = next
  }
  return normalized.length > 0 ? normalized : trimmed
}

export const planFeedbackKindSchema = z.enum(['decision', 'comment'])
export type PlanFeedbackKind = z.infer<typeof planFeedbackKindSchema>

export const planDecisionFeedbackPayloadSchema = z.strictObject({
  optionId: z.string().trim().min(1),
})
export type PlanDecisionFeedbackPayload = z.infer<
  typeof planDecisionFeedbackPayloadSchema
>
export const planFeedbackDecisionPayloadSchema =
  planDecisionFeedbackPayloadSchema
export type PlanFeedbackDecisionPayload = PlanDecisionFeedbackPayload

export const planCommentFeedbackPayloadSchema = z.union([
  z.strictObject({
    body: z.string().trim().min(1).max(10000).optional(),
    contentFormat: z.enum(['markdown', 'richdoc']).optional(),
    content: z.unknown().optional(),
  }),
  z.record(z.string(), z.unknown()),
])
export type PlanCommentFeedbackPayload = z.infer<
  typeof planCommentFeedbackPayloadSchema
>
export const planFeedbackCommentPayloadSchema = planCommentFeedbackPayloadSchema
export type PlanFeedbackCommentPayload = PlanCommentFeedbackPayload

export const planFeedbackPayloadSchema = z.union([
  planDecisionFeedbackPayloadSchema,
  planCommentFeedbackPayloadSchema,
])
export type PlanFeedbackPayload = z.infer<typeof planFeedbackPayloadSchema>

export const planFeedbackCreateSchema = z.strictObject({
  revisionId: z.string().trim().min(1),
  blockId: z.string().trim().min(1),
  kind: planFeedbackKindSchema,
  payload: z.unknown(),
  authorUserId: z.string().optional(),
})
export type PlanFeedbackCreateInput = z.infer<typeof planFeedbackCreateSchema>

export const planFeedbackResolveSchema = z.strictObject({
  revisionId: z.string().trim().min(1),
})
export type PlanFeedbackResolveInput = z.infer<typeof planFeedbackResolveSchema>

export const planFeedbackQuerySchema = z.strictObject({
  revisionId: z.string().trim().min(1).optional(),
})
export type PlanFeedbackQuery = z.infer<typeof planFeedbackQuerySchema>

export const planFeedbackSchema = z.object({
  object: z.literal('projects.plan-feedback'),
  id: z.string(),
  tenantId: z.string().optional(),
  projectId: z.string().optional(),
  planId: z.string(),
  revisionId: z.string(),
  blockId: z.string(),
  kind: planFeedbackKindSchema,
  payload: z.unknown(),
  authorUserId: z.string(),
  resolvedByRevisionId: z.string().nullable().optional(),
  createdAt: z.number().int(),
})
export type PlanFeedback = z.infer<typeof planFeedbackSchema>
export const planFeedbackListSchema = createListSchema(planFeedbackSchema)
export type PlanFeedbackList = z.infer<typeof planFeedbackListSchema>
