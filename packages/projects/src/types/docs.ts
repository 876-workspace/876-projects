import { z } from 'zod'

import { createListSchema } from '../list-schema'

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

export const docsPageSchema = z.object({
  object: z.literal('projects.docs-page'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  key: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  entityId: z.string().nullable(),
  mode: docsPageModeSchema,
  audience: docsAudienceSchema,
  visibility: docsVisibilitySchema,
  lifecycle: docsLifecycleSchema,
  parentPageId: z.string().nullable(),
  navigationOrder: z.number().nullable(),
  publishedRevisionId: z.string().nullable(),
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
  draftedBy: docsDraftedBySchema,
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

export const docsNavigationSchema = z.object({
  object: z.literal('projects.docs-navigation'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  parentId: z.string().nullable(),
  category: z.string().nullable(),
  order: z.number(),
})
export type DocsNavigation = z.infer<typeof docsNavigationSchema>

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

export const DOCS_OBLIGATION_STATES = [
  'open',
  'satisfied',
  'attested',
  'blocked',
  'waived',
] as const
export const docsObligationStateSchema = z.enum(DOCS_OBLIGATION_STATES)
export type DocsObligationState = z.infer<typeof docsObligationStateSchema>

export const DOCS_BLOCK_REASONS = [
  'external-source-unavailable',
  'generator-failed',
  'revision-conflict',
  'insufficient-authority',
  'human-policy-review',
  'source-uncertain',
  'migration-required',
] as const
export const docsBlockReasonSchema = z.enum(DOCS_BLOCK_REASONS)
export type DocsBlockReason = z.infer<typeof docsBlockReasonSchema>

export const docsObligationSchema = z.object({
  object: z.literal('projects.docs-obligation'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  runId: z.string(),
  issueId: z.string().nullable(),
  entityId: z.string(),
  pageId: z.string().nullable(),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  impactKind: z.string(),
  sectionKeys: z.array(z.string()),
  modes: z.array(docsPageModeSchema),
  audiences: z.array(docsAudienceSchema),
  sourceRevision: z.string(),
  sourceFingerprint: z.string().nullable(),
  state: docsObligationStateSchema,
  reason: z.string(),
  createdAt: z.number(),
  resolvedAt: z.number().nullable(),
})
export type DocsObligation = z.infer<typeof docsObligationSchema>
export const docsObligationListSchema = createListSchema(docsObligationSchema)
export type DocsObligationList = z.infer<typeof docsObligationListSchema>

export const docsAttestationSchema = z.object({
  object: z.literal('projects.docs-attestation'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  obligationId: z.string(),
  sectionKeys: z.array(z.string()),
  reason: z.string(),
  sourceRevision: z.string(),
  fingerprintReviewed: z.string().nullable(),
  actorKind: z.enum(['execution', 'user']),
  actorId: z.string().nullable(),
  createdAt: z.number(),
})
export type DocsAttestation = z.infer<typeof docsAttestationSchema>

export const docsWaiverSchema = z.object({
  object: z.literal('projects.docs-waiver'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  obligationId: z.string().nullable(),
  pageId: z.string().nullable(),
  reason: z.string(),
  grantedByKind: z.enum(['execution', 'user']),
  grantedById: z.string().nullable(),
  createdAt: z.number(),
})
export type DocsWaiver = z.infer<typeof docsWaiverSchema>

export const docsPublicationSchema = z.object({
  object: z.literal('projects.docs-publication'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  pageId: z.string(),
  revisionId: z.string(),
  visibility: docsVisibilitySchema,
  publishedAt: z.number(),
  publishedByKind: z.enum(['execution', 'user']).nullable(),
  publishedById: z.string().nullable(),
  createdAt: z.number(),
})
export type DocsPublication = z.infer<typeof docsPublicationSchema>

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
