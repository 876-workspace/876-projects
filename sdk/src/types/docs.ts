import { z } from 'zod'
import {
  docsPublicationEvidenceSchema,
  docsSourceEvidenceSchema,
} from './docs-publication.js'
import {
  docsGapTotalsSchema,
  docsProvenanceSchema,
  docsPublicationBoundarySchema,
} from './docs-progressive.js'

import { DOC_GENERATOR_NAMES } from '../doc-generator-contracts.js'
import { DOCS_ARCHETYPES, composeCategoryGroups } from '../docs-archetypes.js'
import { createListSchema } from '../list-schema.js'
import { docsPagePlacementSchema } from './docs-catalog.js'

export const DOCS_PAGE_MODES = [
  'overview',
  'tutorial',
  'how-to',
  'reference',
  'explanation',
  'runbook',
  'architecture',
] as const
export const docsPageModeSchema = z.enum(DOCS_PAGE_MODES)
export type DocsPageMode = z.infer<typeof docsPageModeSchema>

export const DOCS_AUDIENCES = [
  'user',
  'developer',
  'operator',
  'administrator',
  'internal',
] as const
export const docsAudienceSchema = z.enum(DOCS_AUDIENCES)
export type DocsAudience = z.infer<typeof docsAudienceSchema>

export const DOCS_VISIBILITIES = ['internal', 'customer'] as const
export const docsVisibilitySchema = z.enum(DOCS_VISIBILITIES)
export type DocsVisibility = z.infer<typeof docsVisibilitySchema>

export const DOCS_LIFECYCLES = ['active', 'deprecated', 'archived'] as const
export const docsLifecycleSchema = z.enum(DOCS_LIFECYCLES)
export type DocsLifecycle = z.infer<typeof docsLifecycleSchema>

export const docsArchetypeSchema = z.enum(DOCS_ARCHETYPES)
export const docsProjectConfigSchema = z
  .strictObject({
    object: z.literal('projects.docs-project-config'),
    archetypes: z.array(docsArchetypeSchema),
    categoryGroups: z.array(z.string().trim().min(1).max(80)),
    updatedAt: z.number().int().nonnegative(),
  })
  .superRefine((config, ctx) => {
    const expected = composeCategoryGroups([...new Set(config.archetypes)])
    if (
      expected.length !== config.categoryGroups.length ||
      expected.some((group, index) => config.categoryGroups[index] !== group)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['categoryGroups'],
        message: 'Category groups must match the selected archetypes.',
      })
  })
export const docsProjectConfigInputSchema = z.strictObject({
  archetypes: z.array(docsArchetypeSchema).min(1).max(DOCS_ARCHETYPES.length),
})
export type DocsProjectConfig = z.infer<typeof docsProjectConfigSchema>
export type DocsProjectConfigInput = z.infer<
  typeof docsProjectConfigInputSchema
>

export function defaultDocsProjectConfig(
  archetypes: readonly z.infer<typeof docsArchetypeSchema>[],
  updatedAt = 0
): DocsProjectConfig {
  const unique = [...new Set(archetypes)]
  return docsProjectConfigSchema.parse({
    object: 'projects.docs-project-config',
    archetypes: unique,
    categoryGroups: composeCategoryGroups(unique),
    updatedAt,
  })
}

export const docsPageSchema = z.object({
  sourceReferences: z.array(z.string()).optional(),
  object: z.literal('projects.docs-page'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  key: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  entityId: z.string().nullable(),
  unitKind: z.string().nullable().optional(),
  unitKey: z.string().nullable().optional(),
  unitStatus: z.string().nullable().optional(),
  /** Source anchor paths of a documentation unit; empty for non-unit pages. */
  sourcePaths: z.array(z.string()).optional(),
  mode: docsPageModeSchema,
  audience: docsAudienceSchema,
  visibility: docsVisibilitySchema,
  lifecycle: docsLifecycleSchema,
  parentPageId: z.string().nullable(),
  navigationOrder: z.number().nullable(),
  publishedRevisionId: z.string().nullable(),
  structureVersion: z.number().int().positive().default(1),
  archivedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DocsPage = z.infer<typeof docsPageSchema>
export const docsPageListSchema = createListSchema(docsPageSchema)
export type DocsPageList = z.infer<typeof docsPageListSchema>

export const DOCS_SECTION_OWNERS = [
  'authored',
  'generated-openapi',
  'generated-typedoc',
  'generated-storybook',
  'generated-schema',
  'generated-cli',
  'generated-tool-registry',
  'generated-job-registry',
  'hybrid',
] as const
export const docsSectionOwnerSchema = z.enum(DOCS_SECTION_OWNERS)
export type DocsSectionOwner = z.infer<typeof docsSectionOwnerSchema>

export const docsSectionSchema = z.object({
  possiblyStale: z.boolean().optional(),
  provenance: docsProvenanceSchema.nullable().optional(),
  generated: z
    .strictObject({
      rendererKey: z.enum(DOC_GENERATOR_NAMES),
      generatorVersion: z.string(),
      snapshot: z.unknown(),
      verifiedSha: z.string().nullable(),
    })
    .optional(),
  object: z.literal('projects.docs-section'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  key: z.string(),
  title: z.string(),
  order: z.number(),
  owner: docsSectionOwnerSchema,
  bodyMarkdown: z.string().nullable(),
  sourceFingerprint: z.string().nullable(),
  verifiedRevision: z.string().nullable(),
  verifiedAt: z.number().nullable(),
  visibility: docsVisibilitySchema,
  version: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DocsSection = z.infer<typeof docsSectionSchema>
export const docsSectionListSchema = createListSchema(docsSectionSchema)
export type DocsSectionList = z.infer<typeof docsSectionListSchema>

export const DOCS_REVISION_STATES = [
  'draft',
  'published',
  'superseded',
  'discarded',
] as const
export const docsRevisionStateSchema = z.enum(DOCS_REVISION_STATES)
export type DocsRevisionState = z.infer<typeof docsRevisionStateSchema>

export const docsDraftedBySchema = z.strictObject({
  kind: z.enum(['execution', 'user']),
  id: z.string().min(1).nullable(),
})
export type DocsDraftedBy = z.infer<typeof docsDraftedBySchema>

export const docsRevisionSchema = z.object({
  publicationEvidence: docsPublicationEvidenceSchema.nullable().optional(),
  publicationBoundary: docsPublicationBoundarySchema.nullable().optional(),
  publicationRevision: z.string().nullable().optional(),
  object: z.literal('projects.docs-revision'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  state: docsRevisionStateSchema,
  runId: z.string().nullable(),
  executionId: z.string().nullable(),
  branch: z.string().nullable(),
  pullRequestUrl: z.string().nullable(),
  baseRevision: z.string().nullable(),
  headRevision: z.string().nullable(),
  mergeRevision: z.string().nullable(),
  draftedBy: docsDraftedBySchema.extend({
    kind: z.enum(['execution', 'user', 'generator']),
  }),
  reason: z.string().nullable(),
  createdAt: z.number(),
  publishedAt: z.number().nullable(),
})
export type DocsRevision = z.infer<typeof docsRevisionSchema>
export const docsRevisionListSchema = createListSchema(docsRevisionSchema)
export type DocsRevisionList = z.infer<typeof docsRevisionListSchema>

export const docsRevisionSectionSchema = z.object({
  object: z.literal('projects.docs-revision-section'),
  id: z.string(),
  revisionId: z.string(),
  sectionId: z.string().nullable(),
  key: z.string(),
  title: z.string(),
  order: z.number(),
  owner: docsSectionOwnerSchema,
  bodyMarkdown: z.string().nullable(),
  version: z.number(),
})
export type DocsRevisionSection = z.infer<typeof docsRevisionSectionSchema>

export const docsDraftSectionInputSchema = z.strictObject({
  sectionId: z.string().min(1).nullable().optional(),
  key: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(300),
  order: z.number().int().nonnegative(),
  owner: docsSectionOwnerSchema,
  bodyMarkdown: z.string().nullable(),
  contentFormat: z.enum(['markdown', 'richdoc']).default('markdown'),
})
export type DocsDraftSectionInput = z.infer<typeof docsDraftSectionInputSchema>

export const docsDraftCreateInputSchema = z.strictObject({
  expectedStructureVersion: z.number().int().positive().optional(),
  runId: z.string().min(1),
  executionId: z.string().min(1).nullable().optional(),
  branch: z.string().trim().min(1).max(300).nullable().optional(),
  pullRequestUrl: z.string().url().max(2000).nullable().optional(),
  draftedBy: docsDraftedBySchema,
  sections: z.array(docsDraftSectionInputSchema).min(1).max(200),
})
export type DocsDraftCreateInput = z.infer<typeof docsDraftCreateInputSchema>

export const docsDraftDiffChangeSchema = z.enum([
  'added',
  'removed',
  'changed',
  'unchanged',
])
export type DocsDraftDiffChange = z.infer<typeof docsDraftDiffChangeSchema>

export const docsDraftDiffSchema = z.strictObject({
  key: z.string(),
  change: docsDraftDiffChangeSchema,
  beforeTitle: z.string().nullable(),
  afterTitle: z.string().nullable(),
  beforeBody: z.string().nullable(),
  afterBody: z.string().nullable(),
})
export type DocsDraftDiff = z.infer<typeof docsDraftDiffSchema>

export const docsReviewDraftSchema = z.strictObject({
  object: z.literal('projects.docs-review-draft'),
  revision: docsRevisionSchema,
  baseRevision: docsRevisionSchema.nullable(),
  diff: z.array(docsDraftDiffSchema),
})
export type DocsReviewDraft = z.infer<typeof docsReviewDraftSchema>

export const docsAliasSchema = z.object({
  object: z.literal('projects.docs-alias'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  alias: z.string(),
  pageId: z.string(),
  createdAt: z.number(),
})
export type DocsAlias = z.infer<typeof docsAliasSchema>

export const DOCS_RIGOR_LEVELS = [
  'lightweight',
  'standard',
  'regulated',
] as const
export const docsRigorSchema = z.enum(DOCS_RIGOR_LEVELS)
export type DocsRigor = z.infer<typeof docsRigorSchema>

// Reserved DocsPageLink.relation value for regulated traces-to relations.
// Pages/sections trace to requirement or evidence targets through the
// existing page-links table; no second link store.
export const DOCS_LINK_RELATION_TRACES_TO = 'traces-to' as const

export const docsBaselineSchema = z.object({
  object: z.literal('projects.docs-baseline'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  tag: z.string(),
  createdByKind: z.enum(['execution', 'user']).nullable(),
  createdById: z.string().nullable(),
  createdAt: z.number(),
})
export type DocsBaseline = z.infer<typeof docsBaselineSchema>

export const docsBaselineEntrySchema = z.object({
  object: z.literal('projects.docs-baseline-entry'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  baselineId: z.string(),
  pageId: z.string(),
  revisionId: z.string(),
})
export type DocsBaselineEntry = z.infer<typeof docsBaselineEntrySchema>

export const DOCS_COVERAGE_STATES = [
  'needs-review',
  'possibly-stale',
  'stub',
  'outline',
  'documented',
] as const
export const docsCoverageStateSchema = z.enum(DOCS_COVERAGE_STATES)
export type DocsCoverageState = z.infer<typeof docsCoverageStateSchema>

export const docsCoverageEntrySchema = z.strictObject({
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  kind: z.string(),
  state: docsCoverageStateSchema,
  pageId: z.string().nullable(),
  hasPublishedRevision: z.boolean(),
  totals: docsGapTotalsSchema.optional(),
})
export type DocsCoverageEntry = z.infer<typeof docsCoverageEntrySchema>

export const docsCoverageCountsSchema = z.strictObject({
  total: z.number(),
  'needs-review': z.number(),
  'possibly-stale': z.number(),
  stub: z.number(),
  outline: z.number(),
  documented: z.number(),
})
export type DocsCoverageCounts = z.infer<typeof docsCoverageCountsSchema>

export const docsCoverageSchema = z.strictObject({
  object: z.literal('projects.docs-coverage'),
  counts: docsCoverageCountsSchema,
  entries: z.array(docsCoverageEntrySchema),
  backfillQueue: z.array(docsCoverageEntrySchema),
  truncated: z.boolean(),
  /**
   * Entities per kind: `total` counts every live entity of the kind, `listed`
   * the ones in `entries`. `listed < total` marks that kind as truncated.
   */
  byKind: z
    .record(
      z.string(),
      z.strictObject({
        total: z.number().int().nonnegative(),
        listed: z.number().int().nonnegative(),
      })
    )
    .default({}),
  unboundPages: z.number().int().nonnegative().default(0),
  conceptualAdvisories: z
    .array(
      z.strictObject({
        id: z.string(),
        key: z.string(),
        title: z.string(),
      })
    )
    .default([]),
})
export type DocsCoverage = z.infer<typeof docsCoverageSchema>

/** One publish event for one page revision (D03: formerly DocsPublication). */
export const docsPageReleaseSchema = z.object({
  object: z.literal('projects.docs-page-release'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  revisionId: z.string(),
  visibility: docsVisibilitySchema,
  publishedAt: z.number(),
  publishedByKind: z.enum(['execution', 'user', 'generator']).nullable(),
  publishedById: z.string().nullable(),
  createdAt: z.number(),
})
export type DocsPageRelease = z.infer<typeof docsPageReleaseSchema>

export const docsGeneratedSourceSchema = z.object({
  object: z.literal('projects.docs-generated-source'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  sectionId: z.string(),
  generator: z.string(),
  generatorVersion: z.string(),
  sourceFingerprint: z.string(),
  verifiedSha: z.string().nullable(),
  lastRefreshedAt: z.number().nullable(),
})
export type DocsGeneratedSource = z.infer<typeof docsGeneratedSourceSchema>

export const docsSearchDocumentSchema = z.object({
  object: z.literal('projects.docs-search-document'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  sectionId: z.string().nullable(),
  title: z.string(),
  body: z.string(),
  updatedAt: z.number(),
})
export type DocsSearchDocument = z.infer<typeof docsSearchDocumentSchema>

export const docsPageKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/)
/** First path segments Docs uses for its own pages (D27, Maintain, revisions). */
export const DOCS_RESERVED_KEY_WORDS = [
  'maintain',
  'new',
  'revisions',
  'products',
  'sets',
] as const
export function isReservedDocsPageKey(key: string): boolean {
  const first = key.split('/')[0] ?? ''
  return (DOCS_RESERVED_KEY_WORDS as readonly string[]).includes(first)
}
export const docsSectionKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9-]*$/)

export const docsApplyPageCreateSchema = z.strictObject({
  key: docsPageKeySchema,
  title: z.string().trim().min(1).max(300),
  summary: z
    .string()
    .trim()
    .min(1, 'Summary is required and must not be empty.')
    .max(160, 'Summary must not exceed 160 characters.'),
  entityId: z.string().min(1).nullable().optional(),
  mode: docsPageModeSchema,
  audience: docsAudienceSchema,
  visibility: docsVisibilitySchema.default('internal'),
  parentPageId: z.string().min(1).nullable().optional(),
  navigationOrder: z.number().int().nonnegative().nullable().optional(),
})
export type DocsApplyPageCreate = z.infer<typeof docsApplyPageCreateSchema>

export const docsApplyPatchSectionSchema = z.strictObject({
  provenance: docsProvenanceSchema.nullable().optional(),
  remove: z.boolean().optional(),
  sectionId: z.string().min(1).nullable().optional(),
  key: docsSectionKeySchema,
  title: z.string().trim().min(1).max(300),
  order: z.number().int().nonnegative(),
  owner: docsSectionOwnerSchema,
  bodyMarkdown: z.string().nullable(),
  contentFormat: z.enum(['markdown', 'richdoc']).default('markdown'),
  expectedVersion: z.number().int().nonnegative().nullable().optional(),
})
export type DocsApplyPatchSection = z.infer<typeof docsApplyPatchSectionSchema>

export const docsApplyPatchInputSchema = z
  .strictObject({
    operation: z.literal('patch'),
    expectedStructureVersion: z.number().int().positive().optional(),
    parentPageId: z.string().min(1).nullable().optional(),
    coveredEntityIds: z.array(z.string().min(1)).max(100).optional(),
    pageRef: z.string().trim().min(1).max(320).nullable().optional(),
    createPage: docsApplyPageCreateSchema.nullable().optional(),
    sections: z.array(docsApplyPatchSectionSchema).max(200),
    reason: z.string().trim().min(1).max(2000).nullable().optional(),
    runId: z.string().min(1).nullable().default(null),
    executionId: z.string().min(1).nullable().optional(),
    branch: z.string().trim().min(1).max(300).nullable().optional(),
    pullRequestUrl: z.string().url().max(2000).nullable().optional(),
    draftedBy: docsDraftedBySchema,
  })
  .refine(
    (value) => (value.pageRef ? 1 : 0) + (value.createPage ? 1 : 0) === 1,
    {
      message: 'Provide exactly one of pageRef or createPage.',
      path: ['pageRef'],
    }
  )
  .refine(
    (value) =>
      value.sections.length > 0 ||
      value.parentPageId !== undefined ||
      value.coveredEntityIds !== undefined,
    {
      message: 'Provide section changes or an explicit parentPageId.',
      path: ['sections'],
    }
  )
export type DocsApplyPatchInput = z.infer<typeof docsApplyPatchInputSchema>

export const docsApplyWarningSchema = z.strictObject({
  key: z.string(),
  code: z.string(),
  message: z.string(),
})
export type DocsApplyWarning = z.infer<typeof docsApplyWarningSchema>

export const docsApplyPatchResultSchema = z.strictObject({
  object: z.literal('projects.docs-apply'),
  operation: z.literal('patch'),
  pageId: z.string(),
  pageKey: z.string(),
  pageCreated: z.boolean(),
  revisionId: z.string(),
  revisionState: z.literal('draft'),
  sections: z.array(
    z.strictObject({
      key: z.string(),
      sectionId: z.string().nullable(),
      version: z.number(),
    })
  ),
  warnings: z.array(docsApplyWarningSchema).default([]),
})
export type DocsApplyPatchResult = z.infer<typeof docsApplyPatchResultSchema>

export const docsNavPageSchema = z.strictObject({
  incomplete: z.boolean().optional(),
  id: z.string(),
  key: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  mode: docsPageModeSchema,
  lifecycle: docsLifecycleSchema,
  entityId: z.string().nullable(),
  unitKind: z.string().nullable().optional(),
  unitKey: z.string().nullable().optional(),
  unitStatus: z.string().nullable().optional(),
  parentPageId: z.string().nullable(),
  navigationOrder: z.number().nullable(),
  archivedAt: z.iso.datetime({ offset: true }).nullable().optional(),
})
export type DocsNavPage = z.infer<typeof docsNavPageSchema>

/**
 * The discovered contract behind an endpoint page (D04): the error codes it
 * raises and the SDK methods that call it, from the software graph.
 */
export const docsEndpointContractSchema = z.strictObject({
  entityKey: z.string(),
  raises: z.array(
    z.strictObject({
      code: z.string(),
      status: z.number().int().nullable(),
      message: z.string().nullable(),
    })
  ),
  sdkMethods: z.array(
    z.strictObject({
      key: z.string(),
      name: z.string(),
      signature: z.string().nullable(),
    })
  ),
})
export type DocsEndpointContract = z.infer<typeof docsEndpointContractSchema>

const docsTypeLinkSchema = z.string().nullable()

/**
 * The discovered contract behind an SDK method or type page (D05): the
 * signature, parameters and return type with links to type pages, how the
 * result arrives, and the endpoint the method calls.
 */
export const docsSdkContractSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sdk-method'),
    entityKey: z.string(),
    qualifiedName: z.string(),
    signature: z.string().nullable(),
    parameters: z.array(
      z.strictObject({
        name: z.string(),
        type: z.string(),
        required: z.boolean(),
        default: z.string().nullable(),
        /** Page key of the parameter's type page, when one is written. */
        typePageKey: docsTypeLinkSchema,
      })
    ),
    returns: z.strictObject({
      type: z.string().nullable(),
      typePageKey: docsTypeLinkSchema,
      delivery: z
        .enum(['object', 'envelope', 'thrown-error', 'discriminated-result'])
        .nullable(),
    }),
    endpoint: z
      .strictObject({
        entityKey: z.string(),
        method: z.string().nullable(),
        path: z.string().nullable(),
        pageKey: z.string().nullable(),
      })
      .nullable(),
    raises: z.array(
      z.strictObject({
        code: z.string(),
        status: z.number().int().nullable(),
        message: z.string().nullable(),
      })
    ),
  }),
  z.strictObject({
    kind: z.literal('type'),
    entityKey: z.string(),
    name: z.string(),
    typeKind: z.string().nullable(),
    properties: z.array(
      z.strictObject({
        name: z.string(),
        type: z.string(),
        required: z.boolean(),
        nullable: z.boolean(),
        typePageKey: docsTypeLinkSchema,
      })
    ),
    members: z.array(
      z.strictObject({ value: z.string(), typePageKey: docsTypeLinkSchema })
    ),
    /** The property every variant of a union sets to its own literal. */
    discriminator: z.string().nullable(),
  }),
])
export type DocsSdkContract = z.infer<typeof docsSdkContractSchema>

export const docsPageDetailSchema = z.strictObject({
  approval: z.strictObject({
    awaiting: z.boolean(),
    since: z.number().nullable(),
    approvedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    approvedAt: z.number().nullable(),
  }),
  publication: z
    .strictObject({
      boundary: docsPublicationBoundarySchema.nullable(),
      revision: z.string().nullable(),
      evidence: docsPublicationEvidenceSchema.nullable().optional(),
    })
    .optional(),
  incomplete: z.boolean().optional(),
  object: z.literal('projects.docs-page-detail'),
  /** Product and doc set the page belongs to (D27). */
  placement: docsPagePlacementSchema,
  page: docsPageSchema,
  sections: z.array(docsSectionSchema),
  parents: z.array(docsNavPageSchema),
  contract: docsEndpointContractSchema.nullable().optional(),
  sdk: docsSdkContractSchema.nullable().optional(),
})
export type DocsPageDetail = z.infer<typeof docsPageDetailSchema>

export const docsPageReadOptionsSchema = z.strictObject({
  includePending: z.boolean().optional(),
})
export type DocsPageReadOptions = z.infer<typeof docsPageReadOptionsSchema>

export const docsSearchMatchSchema = z.enum([
  'title',
  'summary',
  'section-title',
  'section-body',
])
export type DocsSearchMatch = z.infer<typeof docsSearchMatchSchema>

export const docsSearchResultSchema = z.strictObject({
  pageId: z.string(),
  pageKey: z.string(),
  pageTitle: z.string(),
  pageSummary: z.string().nullable().optional(),
  sectionId: z.string().nullable(),
  sectionKey: z.string().nullable(),
  sectionTitle: z.string().nullable(),
  match: docsSearchMatchSchema,
})
export type DocsSearchResult = z.infer<typeof docsSearchResultSchema>

export const docsSearchResultListSchema = z.strictObject({
  object: z.literal('projects.docs-search-results'),
  items: z.array(docsSearchResultSchema),
})
export type DocsSearchResultList = z.infer<typeof docsSearchResultListSchema>

export const docsRefreshSectionSchema = z.strictObject({
  sectionId: z.string().min(1),
  generator: z.enum(DOC_GENERATOR_NAMES),
  snapshot: z.unknown(),
})
export type DocsRefreshSection = z.infer<typeof docsRefreshSectionSchema>

export const docsRefreshInputSchema = z.strictObject({
  sections: z.array(docsRefreshSectionSchema).min(1).max(200),
  verifiedSha: z.string().trim().min(1).max(300).nullable(),
  publicationBoundary: docsPublicationBoundarySchema.optional(),
  publicationEvidence: docsPublicationEvidenceSchema.optional(),
  publicationRunId: z.string().optional(),
  publicationSource: docsSourceEvidenceSchema.optional(),
  publicationSourceId: z.string().optional(),
})
export type DocsRefreshInput = z.infer<typeof docsRefreshInputSchema>

export const docsMergeContractSchema = z.strictObject({
  path: z.string().trim().min(1).max(1024),
  type: z.string().trim().min(1).max(120),
  fingerprint: z.string().trim().min(1).max(300),
  source: z.string().trim().min(1).max(300).nullable().optional(),
  /** operationId, MCP tool name, config key, or exported symbol. */
  identity: z.string().trim().min(1).max(300).optional(),
})
export type DocsMergeContract = z.infer<typeof docsMergeContractSchema>

export const docsMergeInputSchema = z.strictObject({
  runId: z.string().min(1),
  baseRevision: z.string().trim().min(1).max(300),
  mergeRevision: z.string().trim().min(1).max(300),
  pullRequestUrl: z.string().url().max(2000).nullable().optional(),
  repositoryId: z.string().min(1).nullable().optional(),
  contracts: z.array(docsMergeContractSchema).max(500).default([]),
  mcpSnapshot: z.unknown().nullable().optional(),
})
export type DocsMergeInput = z.infer<typeof docsMergeInputSchema>

export const docsMergeResultSchema = z.strictObject({
  object: z.literal('projects.docs-merge'),
  runId: z.string(),
  promotedRevisions: z.array(z.string()),
  /** Run drafts not promoted because their contract changed before the merge (D05). */
  outdatedDrafts: z.array(z.string()).default([]),
  skippedDrafts: z.array(z.string()),
  refreshedSections: z.array(z.string()),
  pendingGeneratedSections: z.array(z.string()).default([]),
  updatedBindings: z.array(z.string()),
  docsHealth: z.enum(['clean', 'needs-attention', 'failing']),
  units: z.object({
    covered: z.number(),
    missing: z.array(z.string()),
    stale: z.array(z.string()),
  }),
  warnings: z.array(z.string()),
})
export type DocsMergeResult = z.infer<typeof docsMergeResultSchema>

export const docsBulkPageIdsSchema = z
  .array(z.string().trim().min(1))
  .min(1)
  .max(100)

export const docsBulkPagesInputSchema = z.strictObject({
  pageIds: docsBulkPageIdsSchema,
})
export type DocsBulkPagesInput = z.infer<typeof docsBulkPagesInputSchema>

export const docsDeletePagesInputSchema = docsBulkPagesInputSchema.extend({
  confirm: z.literal(true),
})
export type DocsDeletePagesInput = z.infer<typeof docsDeletePagesInputSchema>

export const docsBulkPagesResultSchema = z.strictObject({
  updated: z.array(z.string()),
  missing: z.array(z.string()),
})
export type DocsBulkPagesResult = z.infer<typeof docsBulkPagesResultSchema>

export const docsPageReadRecordSchema = z.strictObject({
  object: z.literal('projects.docs-page-read'),
  id: z.string(),
  pageId: z.string(),
  day: z.number().int().nonnegative(),
  count: z.number().int().positive(),
})
export type DocsPageReadRecord = z.infer<typeof docsPageReadRecordSchema>

export const docsPageReadPageSummarySchema = z.strictObject({
  pageId: z.string(),
  key: z.string(),
  unitKey: z.string().nullable(),
  unitKind: z.string().nullable(),
  title: z.string(),
  totalReads: z.number().int().nonnegative(),
  uniqueReaders: z.number().int().nonnegative(),
  lastReadDay: z.number().int().nullable(),
})
export type DocsPageReadPageSummary = z.infer<
  typeof docsPageReadPageSummarySchema
>

export const docsPageReadKindSummarySchema = z.strictObject({
  kind: z.string(),
  pageCount: z.number().int().nonnegative(),
  totalReads: z.number().int().nonnegative(),
  uniqueReaders: z.number().int().nonnegative(),
  lastReadDay: z.number().int().nullable(),
  unread: z.boolean(),
})
export type DocsPageReadKindSummary = z.infer<
  typeof docsPageReadKindSummarySchema
>

export const docsPageReadsSummarySchema = z.strictObject({
  object: z.literal('projects.docs-page-reads'),
  projectId: z.string(),
  days: z.number().int().positive(),
  sinceDay: z.number().int().nonnegative(),
  untilDay: z.number().int().nonnegative(),
  totalReads: z.number().int().nonnegative(),
  uniqueReaders: z.number().int().nonnegative(),
  byPage: z.array(docsPageReadPageSummarySchema),
  byKind: z.array(docsPageReadKindSummarySchema),
  unreadKinds: z.array(z.string()),
  stoppedKinds: z.array(z.string()).default([]),
})
export type DocsPageReadsSummary = z.infer<typeof docsPageReadsSummarySchema>

export const docsStopGeneratingInputSchema = z.strictObject({
  kind: z.string().trim().min(1).max(100),
  stop: z.boolean().default(true),
})
export type DocsStopGeneratingInput = z.input<
  typeof docsStopGeneratingInputSchema
>

export const docsStopGeneratingResultSchema = z.strictObject({
  object: z.literal('projects.docs-stopped-kinds'),
  projectId: z.string(),
  kind: z.string(),
  stopped: z.boolean(),
  stoppedKinds: z.array(z.string()),
})
export type DocsStopGeneratingResult = z.infer<
  typeof docsStopGeneratingResultSchema
>
