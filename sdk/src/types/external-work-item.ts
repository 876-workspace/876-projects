import { z } from 'zod'
import { validateBranchFormat } from '../branch-name.js'
import { createListSchema } from '../list-schema.js'
import {
  formalIssueDocumentSchema,
  publicationSuitabilitySchema,
  publicationRecommendationSchema,
  githubIssuePublicationPolicySchema,
  githubIssueTypeSchema,
  githubTypeMappingsSchema,
} from './formal-issue.js'

export const externalWorkItemLinkSchema = z.object({
  object: z.literal('external-work-item-link'),
  id: z.string(),
  tenantId: z.string(),
  workItemId: z.string(),
  provider: z.string(),
  kind: z.string(),
  repositoryId: z.string().nullable(),
  repository: z.string().nullable(),
  externalId: z.string(),
  externalNumber: z.number().int().nullable(),
  externalNodeId: z.string().nullable(),
  url: z.url(),
  titleSnapshot: z.string(),
  externalType: z.string().nullable(),
  externalState: z.string(),
  publicationToken: z.string().nullable(),
  renderedBodyHash: z.string().nullable(),
  formalDocument: formalIssueDocumentSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  origin: z.string(),
  availability: z.string(),
  syncDirection: z.enum(['off', 'inbound', 'two-way']).default('off'),
  lastInboundHash: z.string().nullable().optional(),
  lastOutboundHash: z.string().nullable().optional(),
  conflictAt: z.number().nullable().optional(),
  externalUpdatedAt: z.number(),
  lastSyncedAt: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ExternalWorkItemLink = z.infer<typeof externalWorkItemLinkSchema>
export const externalWorkItemListSchema = createListSchema(
  externalWorkItemLinkSchema
)
export const githubRepositorySyncPolicySchema = z.object({
  policy: z.enum(['off', 'inbound', 'two-way']).default('off'),
  acknowledgedPublicTwoWay: z.boolean().default(false),
  statusMappingEnabled: z.boolean().default(false),
  statusMappings: z.record(z.string(), z.string()).optional(),
})
export type GitHubRepositorySyncPolicy = z.infer<
  typeof githubRepositorySyncPolicySchema
>

export const githubProjectConfigSchema = z.object({
  object: z.literal('github-project-config'),
  projectId: z.string(),
  publicationPolicy: githubIssuePublicationPolicySchema,
  primaryRepositoryId: z.string().nullable(),
  typeMappings: githubTypeMappingsSchema,
  labelMappings: z.record(z.string(), z.string()),
  /** Generated branch names: {identifier} once, {slug} optionally. */
  branchFormat: z
    .string()
    .refine((value) => validateBranchFormat(value).valid, {
      message: 'Invalid branch format.',
    }),
  /** Post an identifier-and-link comment on linked pull requests. */
  linkbacksEnabled: z.boolean(),
  /** Canceling an Issue closes pull requests linked only to it. */
  cancelClosesPullRequests: z.boolean(),
  /** Off by default: lets linked, write-permitted people merge from an Issue. */
  allowMergeFromProjects: z.boolean().optional(),
  /** Off by default: merge readiness also needs 876 verification. */
  requireVerificationForMerge: z.boolean().optional(),
  /** Off by default: execute smart commit commands on default-branch pushes. */
  smartCommitsEnabled: z.boolean().optional(),
  /** Off by default: create Issues from {TEAM}-NEW tokens in pull request bodies. */
  teamNewEnabled: z.boolean().optional(),
  /** Per-repository sync policies: off (default), inbound, two-way. */
  syncPolicies: z
    .record(
      z.string(),
      z.union([
        z.enum(['off', 'inbound', 'two-way']),
        githubRepositorySyncPolicySchema,
      ])
    )
    .default({}),
  /** Workflow status mapping rules for issue sync. */
  statusMappings: z.record(z.string(), z.string()).default({}),
})
export type GitHubProjectConfig = z.infer<typeof githubProjectConfigSchema>
export const githubConfigInputSchema = githubProjectConfigSchema
  .omit({ object: true, projectId: true })
  .partial({
    branchFormat: true,
    linkbacksEnabled: true,
    cancelClosesPullRequests: true,
    syncPolicies: true,
    statusMappings: true,
  })
  .extend({
    actorUserId: z.string().min(1).optional(),
  })
  .strict()
export type GitHubConfigInput = z.input<typeof githubConfigInputSchema>

export const externalCommentLinkSchema = z.object({
  object: z.literal('external-comment-link'),
  id: z.string(),
  tenantId: z.string(),
  commentId: z.string(),
  githubCommentId: z.string(),
  bodyHash: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ExternalCommentLink = z.infer<typeof externalCommentLinkSchema>
export const githubPublicationInputSchema = z.strictObject({
  suitability: publicationSuitabilitySchema
    .optional()
    .describe(
      'Explicit formalization criteria; recommendation is separate from deliberate publication.'
    ),
  repositoryId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Associated Projects repository ID; required when selection is ambiguous.'
    ),
  githubType: githubIssueTypeSchema
    .optional()
    .describe('Explicit formal type when no internal mapping exists.'),
  document: formalIssueDocumentSchema
    .optional()
    .describe(
      'Reviewed structured formal publication document, excluding Delivery content.'
    ),
  securitySensitive: z
    .boolean()
    .default(false)
    .describe('Reject normal publication when work is security-sensitive.'),
})
export type GitHubPublicationInput = z.input<
  typeof githubPublicationInputSchema
>
export const githubPublishInputSchema = githubPublicationInputSchema.extend({
  allowPossibleDuplicates: z
    .boolean()
    .default(false)
    .describe('Explicitly acknowledge reviewed possible duplicate issues.'),
  actorUserId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Projects actor requesting the operation; MCP uses its configured user.'
    ),
})
export type GitHubPublishInput = z.input<typeof githubPublishInputSchema>
export const githubLinkInputSchema = z.strictObject({
  repositoryId: z
    .string()
    .min(1)
    .describe('Authorized associated Projects repository ID.'),
  githubIssueNumber: z
    .number()
    .int()
    .positive()
    .describe('Actual GitHub issue number in the selected repository.'),
  actorUserId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Projects actor requesting the operation; MCP uses its configured user.'
    ),
})
export type GitHubLinkInput = z.infer<typeof githubLinkInputSchema>
export const githubUpdateInputSchema = z.strictObject({
  document: formalIssueDocumentSchema.describe(
    'Reviewed formal document to publish; does not alter internal description.'
  ),
  expectedRemoteBodyHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .describe(
      'Current remote body hash from projects_read resource github_issue; detects intervening changes.'
    ),
  overwriteRemoteChanges: z
    .boolean()
    .default(false)
    .describe(
      'Explicit overwrite approval after reviewing direct remote edits.'
    ),
  actorUserId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Projects actor requesting the operation; MCP uses its configured user.'
    ),
})
export type GitHubUpdateInput = z.input<typeof githubUpdateInputSchema>
export const externalIssueSchema = z.object({
  provider: z.literal('github'),
  externalId: z.string(),
  number: z.number().int(),
  nodeId: z.string(),
  repositoryId: z.string(),
  repository: z.string(),
  title: z.string(),
  body: z.string(),
  state: z.enum(['open', 'closed']),
  type: z.string().nullable(),
  typeId: z.string().nullable(),
  url: z.url(),
  updatedAt: z.number(),
  labels: z.array(z.string()),
  assignee: z
    .object({ id: z.string(), login: z.string() })
    .nullable()
    .optional(),
  assignees: z
    .array(z.object({ id: z.string(), login: z.string() }))
    .optional(),
  milestone: z
    .object({ id: z.string(), number: z.number().int(), title: z.string() })
    .nullable()
    .optional(),
  parent: z
    .object({ id: z.string().optional(), number: z.number().int() })
    .nullable()
    .optional(),
})
export type ExternalIssue = z.infer<typeof externalIssueSchema>
export const githubCapabilitiesSchema = z.object({
  issues: z.object({ read: z.boolean(), write: z.boolean() }),
  issueTypes: z.object({ read: z.boolean(), write: z.boolean() }),
  issueFields: z.object({ read: z.boolean(), write: z.boolean() }),
})
export type GitHubCapabilities = z.infer<typeof githubCapabilitiesSchema>
export const githubPreviewSchema = z.object({
  object: z.literal('github-issue-preview'),
  publicationRecommendation: publicationRecommendationSchema,
  issueId: z.string(),
  repository: z.object({
    id: z.string(),
    name: z.string(),
    defaultBranch: z.string(),
  }),
  githubType: githubIssueTypeSchema,
  title: z.string(),
  body: z.string(),
  document: formalIssueDocumentSchema.describe(
    'Reviewed formal document to publish; does not alter internal description.'
  ),
  labels: z.array(z.string()),
  fields: z.array(z.object({ id: z.string(), value: z.string() })),
  potentialDuplicates: z.array(externalIssueSchema),
  warnings: z.array(z.string()),
  policy: githubIssuePublicationPolicySchema,
  capabilities: githubCapabilitiesSchema,
})
export type GitHubPreview = z.infer<typeof githubPreviewSchema>
export const githubPublicationResultSchema = z.object({
  link: externalWorkItemLinkSchema,
  warnings: z.array(z.string()),
  recovered: z.boolean(),
})
export const githubUpdateResultSchema = z.object({
  link: externalWorkItemLinkSchema,
  warnings: z.array(z.string()),
})
export const githubIssueGetSchema = z.object({
  workItem: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    status: z.string(),
  }),
  link: externalWorkItemLinkSchema,
  externalIssue: externalIssueSchema,
  remoteBodyHash: z.string(),
  syncStatus: z.enum(['current', 'remote-edited', 'linked-existing']),
})
const githubNumericIdSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .refine(
    (id) => Number.isSafeInteger(Number(id)),
    'GitHub ID exceeds supported numeric precision.'
  )
export const githubRepositoryInputSchema = z.strictObject({
  installationId: githubNumericIdSchema,
  githubRepositoryId: githubNumericIdSchema,
})
export type GitHubRepositoryInput = z.infer<typeof githubRepositoryInputSchema>
export const githubRepositoryConnectionSchema = z.object({
  object: z.literal('github-repository-connection'),
  repositoryId: z.string(),
  installationId: z.string(),
  githubRepositoryId: z.string(),
  fullName: z.string(),
})

export const externalTrackingReferenceSchema = z.object({
  provider: z.string(),
  repository: z.string().nullable(),
  number: z.number().int().nullable(),
  type: z.string().nullable(),
  state: z.string(),
  url: z.url(),
})
export type ExternalTrackingReference = z.infer<
  typeof externalTrackingReferenceSchema
>
export type GitHubPrReferenceInput = {
  complete: boolean
  baseBranch: string
  defaultBranch: string
  targetRepository: string
}

export const githubRepositoryAssociationInputSchema = z.strictObject({
  repositoryId: z.string().min(1),
})
export const githubRepositoryRegistrationInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  defaultBranch: z.string().trim().min(1).max(200),
})
