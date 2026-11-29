import { z } from 'zod'

export const DELIVERY_LIBRARY_REPOSITORY_ID = 'delivery-library' as const

export const DOCUMENT_CATEGORIES = [
  'brand assets',
  'content',
  'access',
  'references',
] as const

export const REQUIREMENT_PRIORITIES = [
  'urgent',
  'high',
  'medium',
  'low',
] as const

export const PERMISSIVE_STARTER_LICENSES = [
  'MIT',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'ISC',
] as const

export const PINNED_RESOURCE_KINDS = [
  'stack',
  'starter',
  'skill',
  'component',
  'quality',
] as const

const FORBIDDEN_VERSION_KEYS = new Set(['version', 'schemaVersion'])

/**
 * Recursively collects object paths where forbidden `version` or `schemaVersion` keys appear.
 * Pre-launch Delivery Library manifests, schemas, and DTOs forbid explicit version fields.
 */
export function findForbiddenVersionKeys(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findForbiddenVersionKeys(item, `${path}[${index}]`))
  }
  if (!value || typeof value !== 'object') {
    return []
  }

  const hits: string[] = []
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = `${path}.${key}`
    if (FORBIDDEN_VERSION_KEYS.has(key)) {
      hits.push(nextPath)
    }
    hits.push(...findForbiddenVersionKeys(entry, nextPath))
  }
  return hits
}

export function assertNoVersionKeys(value: unknown, sourceLabel = 'manifest'): void {
  const hits = findForbiddenVersionKeys(value)
  if (hits.length > 0) {
    throw new Error(
      `Forbidden version key(s) in ${sourceLabel}: ${hits.join(', ')}. ` +
        'Delivery Library uses git commit SHAs and forbids version/schemaVersion fields.',
    )
  }
}

function rejectVersionKeys<T extends z.ZodTypeAny>(schema: T): T {
  return z
    .unknown()
    .superRefine((value, ctx) => {
      const hits = findForbiddenVersionKeys(value)
      if (hits.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Forbidden version/schemaVersion key(s) detected at ${hits.join(', ')}`,
        })
      }
    })
    .pipe(schema) as unknown as T
}

export const kebabKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Expected lowercase kebab-case key')

export const nonEmptyStringSchema = z.string().trim().min(1)
export const documentCategorySchema = z.enum(DOCUMENT_CATEGORIES)
export const requirementPrioritySchema = z.enum(REQUIREMENT_PRIORITIES)
export const permissiveLicenseSchema = z.enum(PERMISSIVE_STARTER_LICENSES)
export const pinnedResourceKindSchema = z.enum(PINNED_RESOURCE_KINDS)
export const sha256ChecksumSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/)

export const gitCommitShaPinSchema = z
  .string()
  .trim()
  .min(7)
  .max(64)
  .regex(/^[a-fA-F0-9]+$/, 'Expected hexadecimal git commit SHA')
  .refine((val) => !val.startsWith('-'), 'Invalid git ref')

export const deliveryStackResourceSchema = rejectVersionKeys(
  z.object({
    key: kebabKeySchema,
    name: nonEmptyStringSchema,
    summary: nonEmptyStringSchema,
    runtime: nonEmptyStringSchema,
    packageManager: nonEmptyStringSchema,
    framework: nonEmptyStringSchema,
    database: nonEmptyStringSchema,
    cms: nonEmptyStringSchema.nullable().optional(),
    orm: nonEmptyStringSchema.nullable().optional(),
    authentication: nonEmptyStringSchema.nullable().optional(),
    payments: nonEmptyStringSchema.nullable().optional(),
    styling: nonEmptyStringSchema,
    formsAndValidation: nonEmptyStringSchema,
    emailTransport: nonEmptyStringSchema,
    analyticsAndSeo: nonEmptyStringSchema,
    hosting: nonEmptyStringSchema,
    ciChecks: z.array(nonEmptyStringSchema).default([]),
    constraints: z.array(nonEmptyStringSchema).default([]),
    exclusions: z.array(nonEmptyStringSchema).default([]),
    path: nonEmptyStringSchema,
    guidePath: nonEmptyStringSchema,
    guideMarkdown: z.string(),
  }),
)

const deliveryStarterManifestObjectSchema = z.object({
  key: kebabKeySchema,
  name: nonEmptyStringSchema,
  summary: nonEmptyStringSchema,
  stack: kebabKeySchema,
  sourceUrl: z.string().url(),
  sourceSubpath: nonEmptyStringSchema.nullable().optional(),
  license: permissiveLicenseSchema,
  upstreamCommitSha: z.string().trim().min(7).max(64),
  licenseNotice: nonEmptyStringSchema,
  bootstrapPolicy: nonEmptyStringSchema,
  clientRepoExpectations: z.array(nonEmptyStringSchema).default([]),
  includedAreas: z.array(nonEmptyStringSchema).default([]),
  customisationPoints: z.array(nonEmptyStringSchema).default([]),
})

export const deliveryStarterManifestSchema = rejectVersionKeys(
  deliveryStarterManifestObjectSchema,
)

export const deliveryStarterProvenanceSchema = rejectVersionKeys(
  deliveryStarterManifestObjectSchema.extend({
    path: nonEmptyStringSchema,
    licensePath: nonEmptyStringSchema,
    licenseMarkdown: nonEmptyStringSchema,
  }),
)

export const deliverySkillFrontmatterSchema = rejectVersionKeys(
  z.object({
    name: kebabKeySchema,
    description: nonEmptyStringSchema,
  }),
)

export const deliverySkillResourceSchema = rejectVersionKeys(
  z.object({
    key: kebabKeySchema,
    name: nonEmptyStringSchema,
    description: nonEmptyStringSchema,
    bodyMarkdown: nonEmptyStringSchema,
    path: nonEmptyStringSchema,
  }),
)

export const deliveryComponentResourceSchema = rejectVersionKeys(
  z.object({
    key: kebabKeySchema,
    name: nonEmptyStringSchema,
    summary: nonEmptyStringSchema,
    domain: nonEmptyStringSchema,
    dataContracts: z.record(z.string(), z.unknown()),
    uiStates: z.array(nonEmptyStringSchema).default([]),
    integrations: z.array(nonEmptyStringSchema).default([]),
    securityAndValidation: z.array(nonEmptyStringSchema).default([]),
    acceptanceSignals: z.array(nonEmptyStringSchema).default([]),
    exclusions: z.array(nonEmptyStringSchema).default([]),
    path: nonEmptyStringSchema,
  }),
)

export const deliveryQualityResourceSchema = rejectVersionKeys(
  z.object({
    key: kebabKeySchema,
    title: nonEmptyStringSchema,
    summary: nonEmptyStringSchema,
    checklistItems: z.array(nonEmptyStringSchema).default([]),
    bodyMarkdown: nonEmptyStringSchema,
    path: nonEmptyStringSchema,
  }),
)

export const pinnedLibraryResourceSchema = rejectVersionKeys(
  z.object({
    kind: pinnedResourceKindSchema,
    key: kebabKeySchema,
    path: nonEmptyStringSchema,
    commitSha: nonEmptyStringSchema,
    checksum: sha256ChecksumSchema,
    sourceRepositoryId: nonEmptyStringSchema,
    upstreamSourceUrl: z.string().url().optional(),
    upstreamLicense: nonEmptyStringSchema.optional(),
    upstreamCommitSha: nonEmptyStringSchema.optional(),
  }),
)

export const loadedDeliveryLibrarySchema = rejectVersionKeys(
  z.object({
    repositoryId: nonEmptyStringSchema,
    libraryRoot: nonEmptyStringSchema,
    headCommitSha: nonEmptyStringSchema,
    stacks: z.record(z.string(), deliveryStackResourceSchema),
    starters: z.record(z.string(), deliveryStarterProvenanceSchema),
    skills: z.record(z.string(), deliverySkillResourceSchema),
    components: z.record(z.string(), deliveryComponentResourceSchema),
    quality: z.record(z.string(), deliveryQualityResourceSchema),
    pinsByPath: z.record(z.string(), pinnedLibraryResourceSchema),
  }),
)

export const deliveryLibraryResourceDtoSchema = rejectVersionKeys(
  z.object({
    kind: pinnedResourceKindSchema,
    key: kebabKeySchema,
    title: nonEmptyStringSchema,
    summary: nonEmptyStringSchema,
    path: nonEmptyStringSchema,
    commitSha: nonEmptyStringSchema,
    checksum: sha256ChecksumSchema,
    sourceRepositoryId: nonEmptyStringSchema,
    upstreamSourceUrl: z.string().url().optional(),
    upstreamLicense: nonEmptyStringSchema.optional(),
    upstreamCommitSha: nonEmptyStringSchema.optional(),
  }),
)

export const syncGuidanceItemResultSchema = rejectVersionKeys(
  z.object({
    slug: nonEmptyStringSchema,
    kind: z.enum(['template', 'skill', 'guide', 'reference']),
    guidanceId: nonEmptyStringSchema.nullable(),
    revisionId: nonEmptyStringSchema.nullable(),
    action: z.enum([
      'created',
      'updated',
      'unchanged',
      'planned-create',
      'planned-update',
      'skipped',
    ]),
    commitSha: nonEmptyStringSchema,
    checksum: sha256ChecksumSchema,
  }),
)

export const syncLibraryResultDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('delivery-library-sync'),
    organizationId: nonEmptyStringSchema,
    repositoryId: nonEmptyStringSchema,
    headCommitSha: nonEmptyStringSchema,
    channel: z.enum(['stable', 'canary']),
    dryRun: z.boolean(),
    guidanceAvailable: z.boolean(),
    guidance: z.array(syncGuidanceItemResultSchema),
    counts: z.object({
      guidanceCreated: z.number().int().nonnegative(),
      guidanceUpdated: z.number().int().nonnegative(),
      guidanceUnchanged: z.number().int().nonnegative(),
    }),
  }),
)

export type DocumentCategory = z.infer<typeof documentCategorySchema>
export type RequirementPriority = z.infer<typeof requirementPrioritySchema>
export type PermissiveStarterLicense = z.infer<typeof permissiveLicenseSchema>
export type PinnedResourceKind = z.infer<typeof pinnedResourceKindSchema>

export type DeliveryStackResource = z.infer<typeof deliveryStackResourceSchema>
export type DeliveryStarterProvenance = z.infer<typeof deliveryStarterProvenanceSchema>
export type DeliverySkillResource = z.infer<typeof deliverySkillResourceSchema>
export type DeliveryComponentResource = z.infer<typeof deliveryComponentResourceSchema>
export type DeliveryQualityResource = z.infer<typeof deliveryQualityResourceSchema>
export type PinnedLibraryResource = z.infer<typeof pinnedLibraryResourceSchema>
export type LoadedDeliveryLibrary = z.infer<typeof loadedDeliveryLibrarySchema>
export type DeliveryLibraryResourceDto = z.infer<typeof deliveryLibraryResourceDtoSchema>
export type SyncLibraryResultDto = z.infer<typeof syncLibraryResultDtoSchema>
