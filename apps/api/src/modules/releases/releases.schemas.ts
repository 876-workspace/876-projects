import { z } from 'zod'
import { RELEASE_CHANNELS, RELEASE_STATUSES } from './release-versions.js'

export { RELEASE_CHANNELS, RELEASE_STATUSES }
export type { ReleaseChannel, ReleaseStatus } from './release-versions.js'

export const releaseStatusSchema = z.enum(RELEASE_STATUSES)
export const releaseChannelSchema = z.enum(RELEASE_CHANNELS)

export const RELEASE_DISTRIBUTIONS = [
  'npm',
  'tarball',
  'netlify',
  'vercel',
  'container',
  'store',
  'none',
] as const
export const RELEASE_POLICIES = ['manual', 'train'] as const
export const CHANGE_BUMPS = ['patch', 'minor'] as const
export const CHANGE_CATEGORIES = [
  'added',
  'changed',
  'deprecated',
  'removed',
  'fixed',
  'security',
] as const
export const DEPLOYMENT_ENVIRONMENTS = [
  'preview',
  'staging',
  'production',
] as const
export const DEPLOYMENT_EDITIONS = ['community', 'cloud', 'none'] as const
export const DEPLOYMENT_PROVIDERS = ['netlify', 'vercel', 'other'] as const
export const DEPLOYMENT_STATUSES = [
  'started',
  'succeeded',
  'failed',
  'rolled-back',
] as const

const idParam = z.string().trim().min(1)

/** Shape only; the service rejects non-0.x.y values with projects/release-version-invalid. */
export const releaseVersionSchema = z.string().trim().min(1).max(64)

/** A built artifact: where it is, its digest and who built it (I44, I17). */
export const releaseArtifactSchema = z.strictObject({
  kind: z.enum(['tarball', 'commit', 'build']),
  location: z.string().trim().min(1).max(2000),
  sha256: z.string().trim().regex(/^[0-9a-f]{64}$/),
  builtAt: z.number().int(),
  builder: z.strictObject({
    machine: z.string().trim().min(1).max(200),
    actor: z.string().trim().min(1).max(200),
  }),
  migrations: z.array(z.string().trim().min(1).max(500)).max(500).optional(),
})
export type ReleaseArtifact = z.infer<typeof releaseArtifactSchema>

export const billOfMaterialsSchema = z
  .array(
    z.strictObject({
      package: z.string().trim().min(1).max(300),
      version: z.string().trim().min(1).max(100),
      source: z.enum(['workspace', 'registry']),
      commit: z.string().trim().max(100).nullable().optional(),
    })
  )
  .max(2000)
export type BillOfMaterials = z.infer<typeof billOfMaterialsSchema>

/** Provider ids, commands, smoke check and migration globs. No secrets. */
export const deployConfigSchema = z
  .looseObject({
    smoke: z
      .strictObject({
        url: z.string().trim().url().max(2000),
        expectStatus: z.number().int().min(100).max(599).optional(),
        timeoutMs: z.number().int().min(1).max(600_000).optional(),
      })
      .optional(),
    migrationGlobs: z
      .array(z.string().trim().min(1).max(500))
      .max(50)
      .default(['**/prisma/migrations/**']),
  })
  .nullable()

export const projectReleasesParamsSchema = z.strictObject({
  organizationId: idParam,
  projectId: idParam,
})

export const releaseIdParamsSchema = z.strictObject({
  organizationId: idParam,
  projectId: idParam,
  releaseId: idParam,
})

export const listReleasesQuerySchema = z.strictObject({
  status: releaseStatusSchema.optional(),
  unit: idParam.optional(),
  starting_after: idParam.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

const releaseFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable(),
  startDate: z.number().int().nullable(),
  releaseDate: z.number().int().nullable(),
  commitSha: z.string().trim().min(7).max(64).nullable(),
  tag: z.string().trim().min(1).max(300).nullable(),
  buildNumber: z.number().int().min(0).nullable(),
  artifact: releaseArtifactSchema.nullable(),
  billOfMaterials: billOfMaterialsSchema.nullable(),
  standardsSnapshot: z.record(z.string(), z.unknown()).nullable(),
  notes: z.record(z.string(), z.unknown()).nullable(),
}

export const createReleaseBodySchema = z.strictObject({
  unit: idParam,
  version: releaseVersionSchema,
  name: releaseFields.name.optional(),
  description: releaseFields.description.optional(),
  startDate: releaseFields.startDate.optional(),
  releaseDate: releaseFields.releaseDate.optional(),
})

export const prepareReleaseBodySchema = z.strictObject({
  pre: z.enum(['alpha', 'beta']).optional(),
})

export const updateReleaseBodySchema = z
  .strictObject({
    expectedRevision: z.number().int().min(1),
    status: releaseStatusSchema.optional(),
    version: releaseVersionSchema.optional(),
    name: releaseFields.name.optional(),
    description: releaseFields.description.optional(),
    startDate: releaseFields.startDate.optional(),
    releaseDate: releaseFields.releaseDate.optional(),
    commitSha: releaseFields.commitSha.optional(),
    tag: releaseFields.tag.optional(),
    buildNumber: releaseFields.buildNumber.optional(),
    artifact: releaseFields.artifact.optional(),
    billOfMaterials: releaseFields.billOfMaterials.optional(),
    standardsSnapshot: releaseFields.standardsSnapshot.optional(),
    notes: releaseFields.notes.optional(),
    /** Only with status `released`: the Decision that approves a risky release. */
    decisionId: idParam.optional(),
    waiverNote: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((data) => Object.keys(data).length > 1, {
    message: 'At least one field must be provided to update a release.',
  })

export const removeReleaseBodySchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
})

export const unitParamsSchema = z.strictObject({
  organizationId: idParam,
  projectId: idParam,
  unitId: idParam,
})

export const createReleaseUnitBodySchema = z.strictObject({
  softwareEntityId: idParam.optional(),
  name: z.string().trim().min(1).max(200).optional(),
  key: z.string().trim().min(1).max(100).optional(),
  packageName: z.string().trim().min(1).max(214).nullable().optional(),
  repositoryId: idParam.nullable().optional(),
  sourcePath: z.string().trim().min(1).max(500).nullable().optional(),
  distribution: z.enum(RELEASE_DISTRIBUTIONS).optional(),
  tagPrefix: z.string().trim().min(1).max(214),
  releasePolicy: z.enum(RELEASE_POLICIES).optional(),
  deployConfig: deployConfigSchema.optional(),
  notesTemplate: z.string().max(20_000).nullable().optional(),
  publicChangelog: z.boolean().optional(),
})

export const whatsNewQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const publicChangelogParamsSchema = z.strictObject({
  organizationSlug: idParam,
  unitKey: idParam,
})

export const updateReleaseUnitBodySchema = createReleaseUnitBodySchema
  .omit({ softwareEntityId: true, name: true, key: true })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a release unit.',
  })

export const currentVersionQuerySchema = z.strictObject({
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).default('production'),
  edition: z.enum(DEPLOYMENT_EDITIONS).optional(),
})

export const createChangeEntryBodySchema = z.strictObject({
  summary: z.string().trim().min(1).max(500),
  bump: z.enum(CHANGE_BUMPS).default('patch'),
  category: z.enum(CHANGE_CATEGORIES),
  userVisible: z.boolean().default(true),
  breaking: z.boolean().default(false),
  migration: z.string().trim().max(2000).nullable().optional(),
  source: z.string().trim().min(1).max(500).default('manual'),
  commitSha: z.string().trim().min(7).max(64).nullable().optional(),
  pullRequestUrl: z.string().trim().url().max(2000).nullable().optional(),
  issueId: idParam.nullable().optional(),
  executionId: idParam.nullable().optional(),
})

export const recordDeploymentBodySchema = z.strictObject({
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS),
  edition: z.enum(DEPLOYMENT_EDITIONS).default('none'),
  provider: z.enum(DEPLOYMENT_PROVIDERS),
  providerDeployId: z.string().trim().max(300).nullable().optional(),
  url: z.string().trim().url().max(2000).nullable().optional(),
  status: z.enum(DEPLOYMENT_STATUSES).default('started'),
  replacesDeploymentId: idParam.nullable().optional(),
  verificationId: idParam.nullable().optional(),
  startedAt: z.number().int().optional(),
  finishedAt: z.number().int().nullable().optional(),
  /** Overrides a blocking deploy freeze; needs deployments.promote. */
  overrideReason: z.string().trim().min(1).max(500).optional(),
})

export const deploymentParamsSchema = z.strictObject({
  organizationId: idParam,
  projectId: idParam,
  deploymentId: idParam,
})

export const organizationParamsSchema = z.strictObject({
  organizationId: idParam,
})

export const listChangeEntriesQuerySchema = z.strictObject({
  unreleased: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
})

export const updateDeploymentBodySchema = z
  .strictObject({
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
    providerDeployId: z.string().trim().max(300).nullable().optional(),
    url: z.string().trim().url().max(2000).nullable().optional(),
    verificationId: idParam.nullable().optional(),
    finishedAt: z.number().int().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a deployment.',
  })

export const rollbackBodySchema = z.strictObject({
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS),
  toVersion: releaseVersionSchema.optional(),
  reason: z.string().trim().min(1).max(1000),
  withdraw: z.boolean().default(false),
})

export const currentDeploymentsQuerySchema = z.strictObject({
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  edition: z.enum(DEPLOYMENT_EDITIONS).optional(),
})

export type CreateReleaseInput = z.infer<typeof createReleaseBodySchema>
export type PrepareReleaseInput = z.infer<typeof prepareReleaseBodySchema> & {
  unit: string
}
export type UpdateDeploymentInput = z.infer<typeof updateDeploymentBodySchema>
export type RollbackInput = z.infer<typeof rollbackBodySchema>
export type UpdateReleaseInput = z.infer<typeof updateReleaseBodySchema>
export type ListReleasesQuery = z.infer<typeof listReleasesQuerySchema>
export type CreateReleaseUnitInput = z.infer<typeof createReleaseUnitBodySchema>
export type UpdateReleaseUnitInput = z.infer<typeof updateReleaseUnitBodySchema>
export type CreateChangeEntryInput = z.infer<
  typeof createChangeEntryBodySchema
> & { unit: string }
export type RecordDeploymentInput = z.infer<
  typeof recordDeploymentBodySchema
> & { releaseId: string }

export const shippedQuerySchema = z.strictObject({
  from: z.coerce.number().int().min(0),
  to: z.coerce.number().int().min(0),
  edition: z.enum(['community', 'cloud']).optional(),
  projectIds: z
    .string()
    .trim()
    .min(1)
    .transform((value) => value.split(',').map((id) => id.trim()).filter(Boolean))
    .optional(),
  format: z.enum(['json', 'csv', 'markdown']).default('json'),
})
export type ShippedQuery = z.infer<typeof shippedQuerySchema>

export const compareQuerySchema = z.strictObject({
  from: z.string().trim().min(1).max(100),
  to: z.string().trim().min(1).max(100),
})

export const RELEASE_NOTE_VIEWS = [
  'changelog',
  'internal',
  'public',
  'upgrade',
  'store',
] as const
export type ReleaseNoteView = (typeof RELEASE_NOTE_VIEWS)[number]
export const releaseNoteViewSchema = z.enum(RELEASE_NOTE_VIEWS)

export const releaseNotesContextQuerySchema = z.strictObject({
  views: z
    .string()
    .trim()
    .transform((value) =>
      value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    )
    .pipe(z.array(releaseNoteViewSchema).min(1))
    .optional(),
  groupBy: z.enum(['capability', 'flat']).optional(),
})
export type ReleaseNotesContextQuery = z.infer<
  typeof releaseNotesContextQuerySchema
>

const textNoteViewInputSchema = z.looseObject({
  body: z.string().max(100_000).optional(),
  markdown: z.string().max(100_000).optional(),
  text: z.string().max(100_000).optional(),
  headline: z.string().trim().max(500).optional(),
  state: z.enum(['draft', 'approved']).optional(),
})

const storeLocaleMapSchema = z.record(z.string().trim().min(1).max(32), z.string().max(20_000))

const storeNoteViewInputSchema = z.looseObject({
  apple: storeLocaleMapSchema.optional(),
  google: storeLocaleMapSchema.optional(),
  generic: z.boolean().optional(),
  state: z.enum(['draft', 'approved']).optional(),
})

export const updateReleaseNotesBodySchema = z
  .strictObject({
    expectedRevision: z.number().int().min(1),
    genericStoreText: z.boolean().optional(),
    notes: z.strictObject({
      changelog: textNoteViewInputSchema.optional(),
      internal: textNoteViewInputSchema.optional(),
      public: textNoteViewInputSchema.optional(),
      upgrade: textNoteViewInputSchema.optional(),
      store: storeNoteViewInputSchema.optional(),
    }),
  })
  .refine(
    (data) =>
      Object.keys(data.notes).length > 0 || data.genericStoreText !== undefined,
    {
      message: 'Provide at least one note view or genericStoreText to update.',
    }
  )
export type UpdateReleaseNotesInput = z.infer<
  typeof updateReleaseNotesBodySchema
>

export const approveReleaseNotesParamsSchema = z.strictObject({
  organizationId: idParam,
  projectId: idParam,
  releaseId: idParam,
  view: releaseNoteViewSchema,
})

export const approveReleaseNotesBodySchema = z
  .strictObject({
    expectedRevision: z.number().int().min(1).optional(),
  })
  .optional()
