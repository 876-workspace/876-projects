import { z } from 'zod'
import { createListSchema } from '../list-schema.js'

export const reviewRollupSchema = z.enum([
  'NONE',
  'PENDING',
  'APPROVED',
  'CHANGES_REQUESTED',
  'MIXED',
])
export const checksRollupSchema = z.enum([
  'UNKNOWN',
  'PENDING',
  'PASSING',
  'FAILING',
  'CANCELLED',
])

export const codeReviewerSchema = z.object({
  login: z.string(),
  kind: z.enum(['user', 'team']),
  githubUserId: z.string().nullable(),
  bot: z.boolean(),
  state: z.enum([
    'PENDING',
    'APPROVED',
    'CHANGES_REQUESTED',
    'COMMENTED',
    'DISMISSED',
  ]),
  updatedAt: z.number(),
})

export const codePullRequestSchema = z.object({
  object: z.literal('code-pull-request'),
  id: z.string(),
  tenantId: z.string(),
  repositoryId: z.string(),
  number: z.number().int(),
  url: z.url(),
  title: z.string().nullable(),
  state: z.enum(['open', 'closed', 'merged']),
  draft: z.boolean(),
  author: z.object({ login: z.string(), bot: z.boolean() }).nullable(),
  authorLogin: z.string().nullable(),
  baseBranch: z.string().nullable(),
  headBranch: z.string().nullable(),
  headSha: z.string().nullable(),
  mergeCommitSha: z.string().nullable(),
  mergeable: z.boolean().nullable(),
  mergeableState: z.string().nullable(),
  stats: z.object({
    additions: z.number().nullable(),
    deletions: z.number().nullable(),
    changedFiles: z.number().nullable(),
  }),
  commentCount: z.number().int(),
  latestActivityAt: z.number().nullable(),
  reviewState: reviewRollupSchema,
  reviewers: z.array(codeReviewerSchema),
  checksState: checksRollupSchema,
  checks: z.object({
    state: checksRollupSchema,
    total: z.number().int(),
    pending: z.number().int(),
    failed: z.number().int(),
    headSha: z.string().nullable(),
    unresolved: z.array(
      z.object({
        name: z.string(),
        status: z.enum(['failing', 'pending']),
        url: z.string().nullable(),
      })
    ),
  }),
  previews: z.array(
    z.object({
      provider: z.string(),
      environment: z.string(),
      url: z.url(),
      lastActivityAt: z.number(),
    })
  ),
  openedAt: z.number().nullable(),
  closedAt: z.number().nullable(),
  mergedAt: z.number().nullable(),
  lastEventAt: z.number(),
  lastSyncedAt: z.number().nullable(),
  updatedAt: z.number(),
})
export const codePullRequestListSchema = createListSchema(codePullRequestSchema)

export const codeRepositorySchema = z.object({
  object: z.literal('code-repository'),
  repositoryId: z.string(),
  githubRepositoryId: z.string(),
  installationId: z.string(),
  fullName: z.string(),
  defaultBranch: z.string().nullable(),
  isPrivate: z.boolean().nullable(),
  isArchived: z.boolean(),
  enabled: z.boolean(),
  removedAt: z.number().nullable(),
  installationState: z.string(),
})
export const codeRepositoryListSchema = createListSchema(codeRepositorySchema)

export type CodePullRequest = z.infer<typeof codePullRequestSchema>
export type CodeRepository = z.infer<typeof codeRepositorySchema>
