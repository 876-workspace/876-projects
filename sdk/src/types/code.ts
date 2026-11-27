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
export const pullRequestStateSchema = z.enum(['open', 'closed', 'merged'])
export const pullRequestMergeableStateSchema = z.enum([
  'clean',
  'blocked',
  'unstable',
  'dirty',
  'behind',
  'draft',
  'unknown',
  'has_hooks',
])
export const pullRequestCheckKindSchema = z.enum([
  'check-run',
  'check-suite',
  'status',
])
export const pullRequestCheckStateSchema = z.enum([
  'PENDING',
  'PASSING',
  'FAILING',
  'CANCELLED',
])
export const pullRequestPreviewStateSchema = z.enum([
  'pending',
  'queued',
  'in_progress',
  'success',
  'failure',
  'error',
  'inactive',
])
export const pullRequestReviewerKindSchema = z.enum(['user', 'team'])
export const pullRequestReviewerStateSchema = z.enum([
  'PENDING',
  'APPROVED',
  'CHANGES_REQUESTED',
  'COMMENTED',
  'DISMISSED',
])

export const codeReviewerSchema = z.object({
  login: z.string(),
  kind: pullRequestReviewerKindSchema,
  githubUserId: z.string().nullable(),
  bot: z.boolean(),
  state: pullRequestReviewerStateSchema,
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
  state: pullRequestStateSchema,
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

export const verificationStateSchema = z.enum([
  'not_required',
  'pending',
  'passed',
  'failed',
])
const readinessItemSchema = z.object({ code: z.string(), message: z.string() })
export const mergeReadinessSchema = z.object({
  state: z.enum(['ready', 'blocked', 'merged']),
  blockers: z.array(readinessItemSchema),
  warnings: z.array(readinessItemSchema),
})

/** Issue-facing PR read model. Readiness is computed by the server. */
export const pullRequestSummarySchema = codePullRequestSchema.extend({
  provider: z.literal('github'),
  repository: z.object({
    id: z.string(),
    owner: z.string().nullable(),
    name: z.string().nullable(),
  }),
  verification: z.object({ state: verificationStateSchema }),
  readiness: mergeReadinessSchema,
  merge: z.object({ enabled: z.boolean(), available: z.boolean() }),
  stale: z.boolean(),
  syncedAt: z.number().nullable(),
})
export const pullRequestSummaryListSchema = createListSchema(
  pullRequestSummarySchema
)

export const pullRequestFilesSchema = z.object({
  object: z.literal('pull-request-files'),
  pullRequestNumber: z.number().int(),
  files: z.array(
    z.object({
      filename: z.string(),
      status: z.string(),
      additions: z.number().int(),
      deletions: z.number().int(),
      previousFilename: z.string().nullable(),
    })
  ),
  truncated: z.boolean(),
  limit: z.number().int(),
})

export const mergePullRequestInputSchema = z.strictObject({
  expectedHeadSha: z.string().regex(/^[a-f0-9]{40,64}$/),
  method: z.enum(['merge', 'squash', 'rebase']).optional(),
  /** Set by the Next.js adapter on behalf of the signed-in user. */
  actorUserId: z.string().min(1).optional(),
})
export const mergePullRequestResultSchema = z.object({
  merged: z.literal(true),
  alreadyMerged: z.boolean(),
  pullRequest: pullRequestSummarySchema,
})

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
export type PullRequestSummary = z.infer<typeof pullRequestSummarySchema>
export type MergeReadiness = z.infer<typeof mergeReadinessSchema>
export type PullRequestFiles = z.infer<typeof pullRequestFilesSchema>
export type MergePullRequestInput = z.infer<typeof mergePullRequestInputSchema>
export type MergePullRequestResult = z.infer<
  typeof mergePullRequestResultSchema
>

export const githubOverviewConnectionSchema = z.object({
  state: z.string(),
  accountLogin: z.string().nullable(),
  installationId: z.string().nullable(),
  suspendedAt: z.number().nullable(),
  removedAt: z.number().nullable(),
  missingPermissions: z.array(z.string()),
  missingEvents: z.array(z.string()),
  advice: z.string().nullable(),
})

export const githubOverviewRepositorySchema = z.object({
  repositoryId: z.string(),
  fullName: z.string(),
  defaultBranch: z.string().nullable(),
  isPrivate: z.boolean().nullable(),
  isArchived: z.boolean(),
  enabled: z.boolean(),
  access: z.string(),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      teamIds: z.array(z.string()),
    })
  ),
})

export const githubOverviewHealthSchema = z.object({
  lastWebhookAt: z.number().nullable(),
  lastReconcileAt: z.number().nullable(),
  pendingWebhooks: z.number(),
  recentFailures: z.array(
    z.object({
      eventKind: z.string(),
      attempts: z.number(),
      at: z.number(),
    })
  ),
  missingPermissions: z.array(z.string()),
  missingEvents: z.array(z.string()),
})

export const githubOverviewProjectOptionSchema = z.object({
  projectId: z.string(),
  projectName: z.string(),
  configured: z.boolean(),
  publicationPolicy: z.string(),
  primaryRepositoryId: z.string().nullable(),
  branchFormat: z.string(),
  linkbacksEnabled: z.boolean(),
  cancelClosesPullRequests: z.boolean(),
  allowMergeFromProjects: z.boolean(),
  requireVerificationForMerge: z.boolean(),
})

export const githubOverviewAutomationRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  trigger: z.string(),
  mode: z.string(),
  priority: z.number(),
  enabled: z.boolean(),
  scope: z.enum(['workspace', 'project', 'team']),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  teamId: z.string().nullable(),
  targetBranch: z.string().nullable(),
  targetBranchRegex: z.string().nullable(),
  actions: z.array(z.string()),
  precedenceRank: z.number(),
  precedenceLabel: z.string(),
})

export const githubOverviewSchema = z.object({
  object: z.literal('github-overview'),
  connection: githubOverviewConnectionSchema,
  repositories: z.array(githubOverviewRepositorySchema),
  health: githubOverviewHealthSchema,
  projectOptions: z.array(githubOverviewProjectOptionSchema),
  automationRules: z.array(githubOverviewAutomationRuleSchema).optional().default([]),
})

export const shadowResultSchema = z.object({
  id: z.string(),
  ruleId: z.string(),
  ruleName: z.string(),
  trigger: z.string(),
  issueId: z.string().nullable(),
  wouldChange: z.boolean(),
  reason: z.string(),
  at: z.number(),
})
export const shadowResultListSchema = z.array(shadowResultSchema)

export const projectCodeOverviewSchema = z.object({
  object: z.literal('project-code-overview'),
  projectId: z.string(),
  repositories: z.array(
    z.object({
      repositoryId: z.string(),
      name: z.string(),
      fullName: z.string().nullable(),
      defaultBranch: z.string().nullable(),
      isPrivate: z.boolean().nullable(),
      enabled: z.boolean(),
      access: z.string(),
    })
  ),
  activePullRequests: z.array(pullRequestSummarySchema),
  recentMerges: z.array(pullRequestSummarySchema),
  failingChecks: z.array(
    z.object({
      pullRequestId: z.string(),
      number: z.number().int(),
      title: z.string().nullable(),
      repositoryName: z.string(),
      checksFailed: z.number().int(),
      checksTotal: z.number().int(),
      headSha: z.string().nullable(),
    })
  ),
  automationScope: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      trigger: z.string(),
      mode: z.string(),
      priority: z.number(),
      scope: z.enum(['project', 'tenant']),
    })
  ),
})

export const githubUserLinkSchema = z.object({
  object: z.literal('github-user-link'),
  id: z.string(),
  userId: z.string(),
  githubUserId: z.string(),
  githubLogin: z.string(),
  createdBy: z.string(),
  createdAt: z.number(),
})
export const githubUserLinkListSchema = createListSchema(githubUserLinkSchema)
export type GitHubUserLink = z.infer<typeof githubUserLinkSchema>

export type GitHubOverview = z.infer<typeof githubOverviewSchema>
export type GitHubOverviewAutomationRule = z.infer<
  typeof githubOverviewAutomationRuleSchema
>
export type ShadowResult = z.infer<typeof shadowResultSchema>
export type ProjectCodeOverview = z.infer<typeof projectCodeOverviewSchema>
