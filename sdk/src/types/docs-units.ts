import { z } from 'zod'
import { docsEffectivePolicySchema } from './docs-policy.js'
import { DOCS_GATES, DOCS_REQUIREMENT_TIERS } from '../docs-rules.js'
import {
  DOCS_DEPTHS,
  DOCS_PROJECT_TYPES,
  DOCS_UNIT_KINDS,
} from '../docs-templates.js'
export const docsProjectProfileSchema = z.strictObject({
  containers: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        name: z.string().min(1).max(300),
        type: z.enum(DOCS_PROJECT_TYPES),
        prototype: z.boolean(),
        signals: z.array(z.string().max(300)).max(30),
      })
    )
    .max(200),
  classifiedAt: z.iso.datetime(),
  detectorVersion: z.string().min(1).max(100),
})
export const docsUnitSourceSchema = z.strictObject({
  path: z.string().min(1).max(1024),
  symbol: z.string().max(300).optional(),
  hash: z.string().max(200).optional(),
})
/**
 * Page metadata stored with the page's fields (D06, D07, D15): the short menu
 * label, the countries a page applies in, and an endpoint's audience. They
 * are optional on every write and validated here.
 */
export const docsUnitMetaFieldSchemas = {
  sidebarLabel: z
    .string()
    .trim()
    .min(1)
    .max(35, 'sidebarLabel is at most 35 characters.'),
  regions: z
    .array(
      z
        .string()
        .regex(
          /^(?:[A-Z]{2}|all)$/,
          'regions holds ISO country codes such as JM, or "all".'
        )
    )
    .min(1)
    .max(60),
  audience: z.enum(['public', 'internal']),
} as const
export const docsUnitInputSchema = z
  .strictObject({
    unitKey: z.string().min(1).max(1200),
    kind: z.enum(DOCS_UNIT_KINDS),
    title: z.string().trim().min(1).max(300),
    summary: z.string().trim().min(1).max(160),
    fields: z.record(z.string(), z.unknown()),
    sections: z
      .array(
        z.strictObject({
          heading: z.string().trim().min(1).max(300),
          markdown: z.string().max(50000),
        })
      )
      .min(1)
      .max(30),
    sources: z.array(docsUnitSourceSchema).min(1).max(100),
    confidence: z.enum(['observed', 'inferred']),
  })
  .refine(
    (u) => u.unitKey.startsWith(`${u.kind}:`) && /^.+:.+\/.+$/.test(u.unitKey),
    'Unit key must be kind:container/name'
  )
  .superRefine((unit, ctx) => {
    for (const [name, schema] of Object.entries(docsUnitMetaFieldSchemas)) {
      if (!(name in unit.fields)) continue
      if (name === 'audience' && unit.kind !== 'endpoint') {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', name],
          message: 'audience is set only on endpoint pages.',
        })
        continue
      }
      const parsed = schema.safeParse(unit.fields[name])
      for (const issue of parsed.error?.issues ?? [])
        ctx.addIssue({
          code: 'custom',
          path: ['fields', name, ...issue.path],
          message: issue.message,
        })
    }
  })
export const docsCheckUnitsInputSchema = z.strictObject({
  paths: z
    .array(
      docsUnitSourceSchema
        .pick({ path: true, hash: true })
        .extend({ status: z.enum(['deleted']).optional() })
    )
    .max(200),
  profile: docsProjectProfileSchema.optional(),
  runId: z.string().min(1).max(200).optional(),
  executionId: z.string().min(1).max(200).optional(),
  repositoryId: z.string().min(1).max(200).optional(),
  noImpact: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        reason: z.string().max(2000),
      })
    )
    .max(200)
    .optional(),
})
export const docsWriteUnitsInputSchema = z
  .strictObject({
    batchId: z.string().min(1).max(200),
    // The Execution that publishes these pages; recorded on each revision.
    executionId: z.string().min(1).max(200).optional(),
    units: z.array(docsUnitInputSchema).min(1).max(8),
  })
  .refine(
    (b) => new Set(b.units.map((u) => u.unitKey)).size === b.units.length,
    'Duplicate unit keys'
  )
export const docsUnitStatusSchema = z.enum([
  'stub',
  'draft',
  'verified',
  'stale',
])
/** Write-time check ids (D09): DW-01..DW-14, plus DW-06e for methods and paths in titles. */
export const DOCS_UNIT_CHECK_IDS = [
  'DW-01',
  'DW-02',
  'DW-03',
  'DW-04',
  'DW-05',
  'DW-06',
  'DW-06e',
  'DW-07',
  'DW-08',
  'DW-09',
  'DW-10',
  'DW-11',
  'DW-12',
  'DW-13',
  'DW-14',
] as const
export type DocsUnitCheckId = (typeof DOCS_UNIT_CHECK_IDS)[number]
/** One write-time check result (D09). An error refuses the unit; a warning is saved. */
export const docsUnitFindingSchema = z.object({
  unitKey: z.string(),
  ruleId: z.enum(DOCS_UNIT_CHECK_IDS),
  section: z.string(),
  severity: z.enum(['error', 'warning']),
  match: z.string(),
  message: z.string(),
  fixHint: z.string(),
})
export type DocsUnitFinding = z.infer<typeof docsUnitFindingSchema>
export const docsCheckUnitsResultSchema = z.object({
  depth: z.enum(DOCS_DEPTHS).default('standard'),
  gate: z.enum(DOCS_GATES).default('off'),
  /** The effective documentation policy for the project (D08). */
  policy: docsEffectivePolicySchema.optional(),
  profile: docsProjectProfileSchema.nullable(),
  repoWrites: z.boolean(),
  covered: z.array(
    z.object({
      path: z.string(),
      units: z.array(
        z.object({
          unitKey: z.string(),
          kind: z.enum(DOCS_UNIT_KINDS),
          title: z.string(),
          pageId: z.string(),
          publishedRevisionId: z.string().nullable(),
          pendingRevisionId: z.string().nullable(),
          status: z.union([docsUnitStatusSchema, z.literal('incomplete')]),
          stale: z.boolean(),
        })
      ),
    })
  ),
  missing: z.array(
    z.object({
      path: z.string(),
      suggestedUnitKey: z.string(),
      kind: z.enum(DOCS_UNIT_KINDS),
    })
  ),
  templates: z.partialRecord(z.enum(DOCS_UNIT_KINDS), z.string()),
  owners: z
    .array(
      z.object({
        path: z.string(),
        entityKey: z.string(),
        entityKind: z.string(),
        entityName: z.string(),
      })
    )
    .default([]),
  requirements: z
    .array(
      z.object({
        id: z.string(),
        rule: z.string(),
        tier: z.enum(DOCS_REQUIREMENT_TIERS),
        kind: z.enum(DOCS_UNIT_KINDS),
        label: z.string(),
        requires: z.string(),
        paths: z.array(z.string()),
        suggestedUnitKey: z.string(),
        entityKey: z.string().nullable(),
        status: z.enum(['open', 'satisfied', 'no-impact']),
        state: z
          .enum(['missing', 'stub', 'stale', 'incomplete', 'ok'])
          .optional(),
        missingFields: z.array(z.string()).optional(),
        reason: z.string().optional(),
      })
    )
    .default([]),
  rejected: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .default([]),
  /** Contract entities the changed paths bind to, from discovery (D05). */
  affectedEntities: z
    .array(
      z.object({
        entityKey: z.string(),
        kind: z.string(),
        name: z.string(),
        paths: z.array(z.string()),
      })
    )
    .default([]),
  /**
   * The exact documentation work (D09): each affected entity, plus the
   * types, endpoint and new error codes an affected SDK method or endpoint
   * needs and that have no page yet.
   */
  requiredChanges: z
    .array(
      z.object({
        entityKey: z.string(),
        kind: z.string(),
        unitKind: z.enum(DOCS_UNIT_KINDS),
        action: z.enum(['create', 'update', 'verify']),
        publication: z.object({
          kind: z.string(),
          slug: z.string(),
          exists: z.boolean(),
        }),
        pageKey: z.string().nullable(),
        missingFields: z.array(z.string()),
        template: z.string(),
        reason: z.string(),
        /** A draft for this entity exists, so the change is in hand. */
        satisfied: z.boolean(),
      })
    )
    .default([]),
  /** Gaps outside this change: counted and listed, never blocking (D10). */
  unrelatedGaps: z
    .object({
      count: z.number().int().nonnegative(),
      items: z.array(
        z.object({ entityKey: z.string(), kind: z.string(), state: z.string() })
      ),
    })
    .default({ count: 0, items: [] }),
  /** True when the policy gate is on and a required change has no draft. */
  completionBlocked: z.boolean().default(false),
  decisions: z
    .array(
      z.object({
        path: z.string(),
        decisions: z.array(
          z.object({
            id: z.string(),
            displayId: z.string().nullable(),
            planKey: z.string().nullable(),
            title: z.string(),
            status: z.string(),
          })
        ),
      })
    )
    .default([]),
  staleFromDecisions: z
    .array(
      z.object({
        pageId: z.string(),
        title: z.string(),
        decisionIds: z.array(z.string()),
        labels: z.array(z.string()).default([]),
      })
    )
    .default([]),
  releaseNotices: z
    .array(
      z.object({
        releaseUnitId: z.string(),
        unit: z.string(),
        fileCount: z.number().int().nonnegative(),
        required: z.boolean().default(false),
        message: z.string(),
      })
    )
    .default([]),
})
export const docsWriteUnitsResultSchema = z.object({
  approvalEnabled: z.boolean().optional(),
  depth: z.enum(DOCS_DEPTHS).optional(),
  errors: z
    .array(
      z.object({
        unitKey: z.string(),
        code: z.string(),
        message: z.string(),
        httpStatus: z.number(),
        /** The checks that refused the unit, errors first (D09). */
        findings: z.array(docsUnitFindingSchema).optional(),
        /** Set on the second refused write of this unit in one Execution (D09). */
        escalation: z.string().optional(),
      })
    )
    .default([]),
  published: z.array(
    z.object({
      unitKey: z.string(),
      pageId: z.string(),
      revisionId: z.string(),
      status: z.enum(['published', 'awaiting-approval', 'draft']),
      missingFields: z.array(z.string()).default([]),
      findings: z.array(docsUnitFindingSchema).default([]),
    })
  ),
  replayed: z.boolean(),
})
export type DocsCheckUnitsInput = z.input<typeof docsCheckUnitsInputSchema>
export type DocsCheckUnitsResult = z.infer<typeof docsCheckUnitsResultSchema>
export type DocsWriteUnitsInput = z.input<typeof docsWriteUnitsInputSchema>
