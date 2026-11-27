import { z } from 'zod'
import { resolvedPreferenceSchema } from './preferences.js'

export const guidanceEnforcementSchema = z.enum([
  'mandatory',
  'recommended',
  'optional',
])
export const guidanceScopeTypeSchema = z.enum([
  'system',
  'organization',
  'team',
  'project',
])
export const guidanceOwnerTypeSchema = z.enum(['system', 'organization'])
export const guidanceSourceModeSchema = z.enum([
  'projects',
  'repository',
  'mirrored',
])
export const guidanceKindSchema = z.enum([
  'core',
  'rule',
  'guide',
  'harness-guide',
  'model-guide',
  'reference',
  'template',
  'preference',
  'skill',
  'troubleshooting',
])
export const guidanceApplicabilitySchema = z
  .object({
    workIntents: z.array(z.string()).default([]),
    roles: z.array(z.string()).default([]),
    executionPatterns: z.array(z.string()).default([]),
    harnesses: z.array(z.string()).default([]),
    // Model guides (kind model-guide, Cloud only), broad to specific:
    // developer organization keys (anthropic, google), model families (a
    // trailing * matches by prefix, e.g. gemini-*), canonical model keys.
    // Ignored for every other kind.
    modelDevelopers: z.array(z.string().min(1).max(100)).max(20).default([]),
    modelFamilies: z.array(z.string().min(1).max(200)).max(50).default([]),
    models: z.array(z.string().min(1).max(200)).max(50).default([]),
    recoveryOnly: z.boolean().default(false),
    paths: z.array(z.string().min(1).max(300)).max(50).default([]),
    // Troubleshooting guidance: attach only when the named tool failed and/or
    // returned one of the named error codes. Empty means unconstrained.
    tools: z.array(z.string().min(1).max(100)).max(50).default([]),
    errorCodes: z.array(z.string().min(1).max(200)).max(50).default([]),
    projects: z.array(z.string().min(1).max(100)).max(200).default([]),
    repositories: z.array(z.string().min(1).max(100)).max(200).default([]),
  })
  .strict()
export type GuidanceApplicability = z.infer<typeof guidanceApplicabilitySchema>

export const guidanceStatsSchema = z.object({
  lines: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  tokensEstimate: z.number().int().nonnegative(),
})
export type GuidanceStats = z.infer<typeof guidanceStatsSchema>

export const guidanceResolvedSourceSchema = z.object({
  scope: guidanceScopeTypeSchema,
  shared: z.boolean(),
  revision: z.number().int().positive(),
})
export type GuidanceResolvedSource = z.infer<
  typeof guidanceResolvedSourceSchema
>

/** Computes line count, UTF-8 byte size, and estimated tokens (`ceil(bytes / 4)`) for markdown content. */
export function computeGuidanceStats(bodyMarkdown: string): GuidanceStats {
  const bytes = new TextEncoder().encode(bodyMarkdown).length
  const lines =
    bodyMarkdown.length === 0
      ? 0
      : bodyMarkdown.endsWith('\n')
        ? bodyMarkdown.split(/\r?\n/).length - 1
        : bodyMarkdown.split(/\r?\n/).length
  return {
    lines,
    bytes,
    tokensEstimate: Math.ceil(bytes / 4),
  }
}
export const guidanceCardSchema = z
  .object({
    summary: z
      .string()
      .min(1)
      .refine(
        (value) => value.trim().split(/\s+/).length <= 120,
        'Cards must contain at most 120 words'
      ),
    rules: z.array(z.string()).default([]),
  })
  .strict()
  .refine(
    (value) =>
      [value.summary, ...value.rules].join(' ').trim().split(/\s+/).length <=
      120,
    'Cards must contain at most 120 words'
  )
export const guidanceRevisionInputSchema = z
  .object({
    bodyMarkdown: z
      .string()
      .min(1)
      .refine(
        (value) => new TextEncoder().encode(value).length <= 131072,
        'Guidance body exceeds 128 KiB'
      ),
    card: guidanceCardSchema,
    applicability: guidanceApplicabilitySchema,
    enforcement: guidanceEnforcementSchema,
    changeSummary: z.string().max(1000),
  })
  .strict()
export const guidanceArtifactInputObjectSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9._-]+(?:\/[a-z0-9._-]+)*$/)
      .max(160),
    name: z.string().min(1).max(200),
    description: z.string().max(1000),
    kind: guidanceKindSchema,
    ownerType: guidanceOwnerTypeSchema.default('system'),
    ownerId: z.string().nullable().default(null),
    // Scopes: 'system' (null scopeId), 'organization' (null scopeId for the
    // default across all organizations, or an organization ID), 'team' (team ID),
    // and 'project' (project ID).
    scopeType: guidanceScopeTypeSchema.default('system'),
    scopeId: z.string().nullable().default(null),
    organizationId: z.string().min(1).nullable().default(null),
    locked: z.boolean().default(false),
    sourceMode: guidanceSourceModeSchema.default('projects'),
    sourceRepositoryId: z.string().nullable().default(null),
    sourcePath: z.string().max(1024).nullable().default(null),
    sourceRevision: z.string().max(200).nullable().default(null),
    sourceChecksum: z.string().max(200).nullable().default(null),
    sourceSyncedAt: z.number().int().nullable().default(null),
    protected: z.boolean().default(false),
  })
  .strict()
export const guidanceArtifactInputSchema =
  guidanceArtifactInputObjectSchema.superRefine((value, ctx) => {
    const validTenantScope =
      (value.scopeType === 'system' &&
        value.scopeId === null &&
        value.organizationId === null) ||
      (value.scopeType === 'organization' &&
        value.scopeId === null &&
        value.organizationId === null) ||
      (value.scopeType === 'organization' &&
        value.scopeId !== null &&
        value.organizationId === value.scopeId) ||
      ((value.scopeType === 'team' || value.scopeType === 'project') &&
        value.scopeId !== null &&
        value.organizationId !== null)
    if (!validTenantScope) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Invalid guidance scope and organizationId combination for scopeType',
        path: ['organizationId'],
      })
    }
    const validOwner =
      (value.ownerType === 'system' && value.ownerId === null) ||
      (value.ownerType === 'organization' &&
        value.ownerId !== null &&
        value.ownerId === value.organizationId)
    if (!validOwner) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid guidance ownerType and ownerId combination',
        path: ['ownerId'],
      })
    }
  })
export function guidanceScopeKey(scopeType: string, scopeId: string | null) {
  return `${scopeType}:${scopeId ?? '*'}`
}
/**
 * Response parsing is tolerant of additive fields: a client built before the
 * API gained a field must keep working (PROJ-174: scoped guidance added
 * `organizationId`, `scopeKey`, `locked` and `sourceMode`, and every strict
 * response schema in older MCP builds rejected them as
 * `projects/invalid-response`). Request inputs stay strict. Enum values are
 * still validated: an unknown `kind` or scope is a breaking change that the
 * client-version check reports instead.
 */
export const guidancePatchApplicabilityInputSchema = z
  .object({
    projects: z.array(z.string().min(1).max(100)).max(200).optional(),
    repositories: z.array(z.string().min(1).max(100)).max(200).optional(),
    applicability: guidanceApplicabilitySchema.partial().optional(),
    changeSummary: z.string().max(1000).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.projects !== undefined ||
      value.repositories !== undefined ||
      value.applicability !== undefined,
    'At least one applicability field is required'
  )
export type GuidancePatchApplicabilityInput = z.infer<
  typeof guidancePatchApplicabilityInputSchema
>
const guidanceResponseApplicabilitySchema = z
  .object({
    workIntents: z.array(z.string()).default([]),
    roles: z.array(z.string()).default([]),
    executionPatterns: z.array(z.string()).default([]),
    harnesses: z.array(z.string()).default([]),
    modelDevelopers: z.array(z.string()).default([]),
    modelFamilies: z.array(z.string()).default([]),
    models: z.array(z.string()).default([]),
    recoveryOnly: z.boolean().default(false),
    paths: z.array(z.string()).default([]),
    tools: z.array(z.string()).default([]),
    errorCodes: z.array(z.string()).default([]),
    projects: z.array(z.string()).default([]),
    repositories: z.array(z.string()).default([]),
  })
  .loose()
const guidanceResponseCardSchema = z
  .object({
    summary: z.string().min(1),
    rules: z.array(z.string()).default([]),
  })
  .loose()
export const guidanceRevisionSchema = guidanceRevisionInputSchema
  .extend({
    applicability: guidanceResponseApplicabilitySchema,
    card: guidanceResponseCardSchema,
    id: z.string(),
    guidanceId: z.string(),
    revision: z.number().int().positive(),
    checksum: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    source: z.enum(['seed', 'console', 'api']),
    createdByUserId: z.string().nullable(),
    createdAt: z.number(),
    stats: guidanceStatsSchema.optional(),
  })
  .loose()
export const guidanceArtifactStatusSchema = z.enum([
  'draft',
  'published',
  'retired',
])
const guidanceArtifactObjectSchema = guidanceArtifactInputObjectSchema.extend({
  id: z.string(),
  scopeKey: z.string().default('system:*'),
  status: guidanceArtifactStatusSchema,
  managedBy: z.enum(['seed', 'console']),
  stableRevisionId: z.string().nullable(),
  canaryRevisionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export const guidanceArtifactSchema = guidanceArtifactObjectSchema.loose()
export const guidanceResolveInputSchema = z
  .object({
    mode: z
      .enum(['resolve', 'catalog'])
      .default('resolve')
      .describe('Resolve applicable cards or discover the published catalog.'),
    workIntent: z
      .enum([
        'planning',
        'implementation',
        'review',
        'verification',
        'investigation',
        'documentation',
        'reconciliation',
      ])
      .default('implementation')
      .describe('Authorized workflow being performed.'),
    projectId: z.string().optional().describe('Owning Project ID.'),
    issueId: z.string().optional().describe('Assigned Issue ID.'),
    runId: z.string().optional().describe('Current implementation Run ID.'),
    executionId: z
      .string()
      .optional()
      .describe(
        'Actual Execution ID; authoritative source of harness identity.'
      ),
    executionPattern: z
      .enum(['direct', 'orchestrated', 'parallel', 'continued', 'mixed'])
      .default('direct')
      .describe('Actual execution topology.'),
    role: z
      .string()
      .default('implementer')
      .describe('Assigned execution role; workers use worker.'),
    harnessKey: z
      .string()
      .optional()
      .describe(
        'Harness identity before an Execution exists; ignored when Execution is known.'
      ),
    recovery: z
      .boolean()
      .default(false)
      .describe('True at resume, takeover or degraded tracking recovery.'),
    model: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe(
        'Your model identifier when no Execution is known, for example claude-sonnet-5-5; ignored when the Execution has a model.'
      ),
    targets: z
      .array(
        z
          .object({
            harness: z.string().min(1).max(100).optional(),
            model: z.string().min(1).max(200).optional(),
          })
          .strict()
      )
      .max(10)
      .optional()
      .describe(
        'Candidate workers you plan to delegate to; each gets its own resolved model and guidance in targets.'
      ),
    channel: z
      .enum(['stable', 'canary'])
      .default('stable')
      .describe('Guidance release channel; canary is for internal evaluation.'),
    repoContract: z
      .enum(['current', 'stale', 'missing', 'edited-by-hand', 'unknown'])
      .default('unknown')
      .describe('Observed repository contract state from 876 projects doctor.'),
    bundledCoreVersion: z
      .number()
      .int()
      .optional()
      .describe('Core version bundled in the MCP runtime.'),
    boundary: z
      .enum([
        'startup',
        'role',
        'topology',
        'resume',
        'verification',
        'reconciliation',
        'completion',
      ])
      .default('startup')
      .describe(
        'Logical boundary triggering re-resolution and exposure deduplication.'
      ),
    paths: z
      .array(z.string().min(1).max(1024))
      .max(200)
      .optional()
      .describe(
        'Workspace-relative paths the work touches; filters path-scoped guidance.'
      ),
    teamIds: z
      .array(z.string().min(1))
      .max(20)
      .optional()
      .describe(
        'Teams whose guidance applies in addition to the project lead team.'
      ),
    toolName: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('MCP tool that failed; selects troubleshooting guidance.'),
    errorCode: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe('Error code the failed tool returned.'),
    repository: z
      .string()
      .min(1)
      .max(2000)
      .optional()
      .describe(
        'TODO(guidance): Description for optional repository parameter (remote URL or Repository id) on projects_context.'
      ),
  })
  .strict()
export const modelMatchSchema = z.enum(['developer', 'family', 'model'])
export type ModelMatch = z.infer<typeof modelMatchSchema>

export const resolvedGuidanceSchema = z
  .object({
    slug: z.string(),
    name: z.string(),
    description: z.string().default(''),
    kind: guidanceKindSchema,
    modelMatch: modelMatchSchema.optional(),
    matchedBy: z.array(modelMatchSchema).optional(),
    guidanceId: z.string(),
    revisionId: z.string(),
    revision: z.number(),
    digest: z.string(),
    enforcement: guidanceEnforcementSchema,
    card: guidanceResponseCardSchema,
    scopeType: guidanceScopeTypeSchema.default('system'),
    scopeId: z.string().nullable().default(null),
    locked: z.boolean().default(false),
    sourceMode: guidanceSourceModeSchema.default('projects'),
    sourcePath: z.string().nullable().default(null),
    source: z.union([guidanceResolvedSourceSchema, z.string()]).optional(),
    stats: guidanceStatsSchema.optional(),
    large: z.boolean().optional(),
    trustTier: guidanceScopeTypeSchema.default('system'),
    fetchWith: z.literal('guidance_get'),
  })
  .loose()
export type ResolvedGuidance = z.infer<typeof resolvedGuidanceSchema>

export const guidanceResolvedModelSchema = z
  .object({
    requested: z.string().nullable(),
    modelKey: z.string().nullable(),
    modelFamily: z.string().nullable(),
    modelDeveloper: z.string().nullable(),
    resolved: z.boolean(),
  })
  .loose()
export type GuidanceResolvedModel = z.infer<typeof guidanceResolvedModelSchema>

export const guidanceTargetResultSchema = z.object({
  input: z.object({
    harness: z.string().optional(),
    model: z.string().optional(),
  }),
  resolved: z
    .object({
      harnessKey: z.string().nullable(),
      modelKey: z.string().nullable(),
      modelFamily: z.string().nullable(),
    })
    .nullable(),
  guidance: z.array(resolvedGuidanceSchema),
})
export type GuidanceTargetResult = z.infer<typeof guidanceTargetResultSchema>

export const guidanceResolveResultSchema = z
  .object({
    compliance: z
      .object({
        tasks: z.enum(['present', 'missing', 'unknown']),
        evidence: z.enum(['ready', 'pending', 'unknown']),
        docs: z.enum(['not-required', 'open', 'ready']),
      })
      .loose()
      .default({
        tasks: 'unknown',
        evidence: 'unknown',
        docs: 'not-required',
      }),
    required: z.array(resolvedGuidanceSchema),
    recommended: z.array(resolvedGuidanceSchema),
    optional: z.array(resolvedGuidanceSchema),
    coreVersion: z.number(),
    repoContract: guidanceResolveInputSchema.shape.repoContract,
    harnessUnknown: z.boolean(),
    stale: z.boolean(),
    guidanceDegraded: z.boolean(),
    resolutionVersion: z.string(),
    // Published version of the visible guidance for the requested channel.
    version: z.number().int().nonnegative().default(0),
    warnings: z.array(
      z.object({ code: z.string(), message: z.string() }).loose()
    ),
    /** Agent-visible settings for the resolved project (plan §9). */
    preferences: z.array(resolvedPreferenceSchema).default([]),
    model: guidanceResolvedModelSchema.nullable().optional(),
    targets: z.array(guidanceTargetResultSchema).default([]),
    stats: guidanceStatsSchema.optional(),
    releaseState: z.string().nullable().optional(),
  })
  .loose()
export type GuidanceArtifact = z.infer<typeof guidanceArtifactSchema>
export type GuidanceRevision = z.infer<typeof guidanceRevisionSchema>
export type GuidanceRevisionInput = z.infer<typeof guidanceRevisionInputSchema>
export type GuidanceArtifactInput = z.infer<typeof guidanceArtifactInputSchema>
export type GuidanceResolveInput = z.infer<typeof guidanceResolveInputSchema>
export type GuidanceResolveResult = z.infer<typeof guidanceResolveResultSchema>
export type GuidanceEntry = {
  artifact: Omit<z.infer<typeof guidanceArtifactObjectSchema>, 'scopeKey'> & {
    scopeKey?: string
  }
  revision: GuidanceRevision
  source?: string
}

export const guidanceVersionSchema = z.object({
  object: z.literal('guidance-version').default('guidance-version'),
  channel: z.enum(['stable', 'canary']),
  // System plus organization publication counters; only ever increases.
  version: z.number().int().nonnegative(),
})
export type GuidanceVersion = z.infer<typeof guidanceVersionSchema>
export const GUIDANCE_PERMISSIONS = [
  'guidance.read',
  'guidance.draft',
  'guidance.publish',
] as const
export type GuidancePermission = (typeof GUIDANCE_PERMISSIONS)[number]

export const instructionArchiveFileSchema = z
  .object({
    path: z.string().min(1).max(1024),
    content: z.string().max(131072),
  })
  .strict()

export const instructionArchiveInputSchema = z
  .object({
    repositoryId: z.string().min(1).optional(),
    remoteUrl: z.string().min(1).max(2000).optional(),
    revision: z.string().min(7).max(64),
    files: z.array(instructionArchiveFileSchema).max(300),
  })
  .strict()

export const instructionArchiveSkippedSchema = z
  .object({
    path: z.string(),
    reason: z.string(),
  })
  .loose()

export const instructionArchiveResultSchema = z
  .object({
    archived: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
    skipped: z.array(instructionArchiveSkippedSchema),
  })
  .loose()

export type InstructionArchiveFile = z.infer<
  typeof instructionArchiveFileSchema
>
export type InstructionArchiveInput = z.infer<
  typeof instructionArchiveInputSchema
>
export type InstructionArchiveSkipped = z.infer<
  typeof instructionArchiveSkippedSchema
>
export type InstructionArchiveResult = z.infer<
  typeof instructionArchiveResultSchema
>

export const guidanceForRepositoryItemSchema = z.object({
  guidanceId: z.string(),
  slug: z.string(),
  kind: z.enum(['rule', 'skill']),
  scopeType: z.enum(['organization', 'team']),
  scopeId: z.string().nullable(),
  channel: z.enum(['stable', 'canary']),
  revisionId: z.string(),
  revision: z.number().int().positive(),
  targetPath: z.string(),
  body: z.string(),
  sha256: z.string(),
  applicability: guidanceApplicabilitySchema,
})

export const guidanceForRepositoryResultSchema = z.object({
  organizationId: z.string(),
  repositoryId: z.string().nullable(),
  channel: z.enum(['stable', 'canary']),
  files: z.array(guidanceForRepositoryItemSchema),
})

export const guidanceProposeUpstreamInputSchema = z
  .object({
    body: z.string().min(1),
    repository: z.string().min(1).max(2000).optional(),
  })
  .strict()

export const guidanceProposeUpstreamResultSchema = z.object({
  artifact: guidanceArtifactSchema,
  revision: guidanceRevisionSchema,
})

export const STANDARDS_CHECK_FINDING_KINDS = [
  'edited',
  'behind',
  'missing',
  'unknown',
  'broken',
] as const
export const standardsCheckFindingKindSchema = z.enum(
  STANDARDS_CHECK_FINDING_KINDS
)

export const standardsCheckFindingSchema = z.object({
  kind: standardsCheckFindingKindSchema,
  path: z.string().min(1).max(1024),
  slug: z.string().nullable().optional(),
  revision: z.number().int().positive().nullable().optional(),
  latestRevision: z.number().int().positive().nullable().optional(),
  target: z.string().nullable().optional(),
  message: z.string().max(2000).optional(),
})

export const standardsCheckLockEntrySchema = z.object({
  path: z.string().min(1).max(1024),
  slug: z.string().min(1),
  revision: z.number().int().positive(),
  sha256: z.string().min(1).max(128),
  channel: z.enum(['stable', 'canary']).optional(),
})

export const standardsCheckLockSchema = z.object({
  organization: z.string().min(1),
  generatedAt: z.string().min(1),
  files: z.array(standardsCheckLockEntrySchema),
})

export const standardsCheckInputSchema = z
  .object({
    result: z.enum(['clean', 'findings']),
    findings: z.array(standardsCheckFindingSchema).max(500).default([]),
    lock: standardsCheckLockSchema.nullable().optional(),
    summary: z.string().max(2000).optional(),
  })
  .strict()

export const standardsCheckResultSchema = z.object({
  id: z.string(),
  repositoryId: z.string(),
  result: z.enum(['clean', 'findings']),
  status: z.enum(['passed', 'failed']),
  findingCount: z.number().int().nonnegative(),
  verifiedAt: z.number(),
})

export type GuidanceForRepositoryItem = z.infer<
  typeof guidanceForRepositoryItemSchema
>
export type GuidanceForRepositoryResult = z.infer<
  typeof guidanceForRepositoryResultSchema
>
export type GuidanceProposeUpstreamInput = z.infer<
  typeof guidanceProposeUpstreamInputSchema
>
export type GuidanceProposeUpstreamResult = z.infer<
  typeof guidanceProposeUpstreamResultSchema
>
export type StandardsCheckFindingKind = z.infer<
  typeof standardsCheckFindingKindSchema
>
export type StandardsCheckFinding = z.infer<typeof standardsCheckFindingSchema>
export type StandardsCheckLockEntry = z.infer<
  typeof standardsCheckLockEntrySchema
>
export type StandardsCheckLock = z.infer<typeof standardsCheckLockSchema>
export type StandardsCheckInput = z.infer<typeof standardsCheckInputSchema>
export type StandardsCheckResult = z.infer<typeof standardsCheckResultSchema>
