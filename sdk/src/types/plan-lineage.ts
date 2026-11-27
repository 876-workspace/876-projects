import { z } from 'zod'

export const actorProvenanceSchema = z.strictObject({
  principalUserId: z.string().min(1).nullable(),
  actorKind: z.enum(['human', 'ai', 'system']),
  submittedVia: z.strictObject({
    harness: z.string().min(1).nullable(),
    harnessVersion: z.string().min(1).nullable(),
    provider: z.string().min(1).nullable(),
    model: z.string().min(1).nullable(),
  }),
  draftedBy: z
    .strictObject({ provider: z.string().min(1), model: z.string().min(1) })
    .nullable(),
  attestation: z.enum(['verified', 'declared', 'unknown']),
  executionId: z.string().min(1).nullable(),
  runId: z.string().min(1).nullable(),
  source: z.enum(['web', 'api', 'mcp', 'automation', 'migration']),
})
export type ActorProvenance = z.infer<typeof actorProvenanceSchema>

/** The work target a plan supersession applies to. */
export const planSupersedeTargetTypeSchema = z.enum(['project', 'issue', 'goal'])

export const planSupersedeSchema = z.strictObject({
  predecessorIds: z
    .array(z.string().min(1))
    .min(1)
    .max(20)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Predecessors must be distinct.'
    )
    .describe('Existing predecessor Plan IDs linked to this target.'),
  targetType: planSupersedeTargetTypeSchema.describe(
    'Owning work target for this supersession.'
  ),
  targetId: z
    .string()
    .min(1)
    .describe('Existing target database ID in this Project.'),
  reason: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .describe('Durable reason the successor replaces these plans.'),
  authorUserId: z
    .string()
    .min(1)
    .optional()
    .describe('Accountable human principal from trusted caller context.'),
  authorExecutionId: z
    .string()
    .min(1)
    .optional()
    .describe('Actual AI execution submitting the supersession.'),
})
export type PlanSupersedeInput = z.infer<typeof planSupersedeSchema>

export const planLineageSchema = z.object({
  object: z.literal('projects.plan-lineage'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  successorId: z.string(),
  predecessorIds: z.array(z.string()),
  targetType: planSupersedeTargetTypeSchema,
  targetId: z.string(),
  reason: z.string().nullable(),
  provenance: actorProvenanceSchema,
  createdAt: z.number().int(),
})
export type PlanLineage = z.infer<typeof planLineageSchema>
