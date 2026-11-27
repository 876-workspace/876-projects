import {
  pullRequestCheckKindSchema,
  pullRequestCheckStateSchema,
  pullRequestPreviewStateSchema,
  pullRequestStateSchema,
} from '@876/projects/code'
import { z } from 'zod'
import {
  githubCheckRunSchema,
  githubCheckSuiteSchema,
  githubPullRequestSchema,
  githubReviewSchema,
  isReviewState,
} from '../../providers/github/github-pull-requests.js'

/**
 * Receipt-time extraction. Every schema here reduces a GitHub payload to the
 * structured facts the processor needs, so no PR body, review text or comment
 * text is ever queued or stored.
 */

const positiveId = z.number().int().positive().refine(Number.isSafeInteger)
const timestamp = z.iso
  .datetime({ offset: true })
  .transform((value) => Math.floor(Date.parse(value) / 1000))

export const githubWebhookEventKindSchema = z.enum([
  'issues',
  'pull-request-merged',
  'pull-request-updated',
  'push-updated',
  'pull-request-review',
  'check',
  'deployment-status',
  'installation',
  'installation-repositories',
  'repository',
  'issue-comment',
  'pull-request-comment',
])
export const githubWebhookReceiptStatusSchema = z.enum(['pending', 'processed'])
export const githubWorkspaceInstallationStateSchema = z.enum([
  'active',
  'suspended',
  'removed',
])

export const envelopeSchema = z.object({
  installation: z.object({ id: positiveId }),
  repository: z.object({ id: positiveId }),
})

const reviewerSchema = z.object({
  login: z.string().min(1).max(100),
  githubUserId: z.string().nullable(),
  bot: z.boolean(),
})

/** The normalized pull request stored in a queued receipt. */
export const pullRequestSnapshotSchema = z.object({
  number: z.number().int().positive(),
  url: z.url(),
  title: z.string().max(300).optional(),
  state: pullRequestStateSchema,
  draft: z.boolean(),
  authorLogin: z.string().nullable(),
  authorIsBot: z.boolean(),
  authorGithubUserId: z.string().nullable().optional(),
  baseBranch: z.string(),
  headBranch: z.string(),
  headSha: z.string(),
  baseSha: z.string(),
  mergeCommitSha: z.string().nullable(),
  additions: z.number().int().nullable(),
  deletions: z.number().int().nullable(),
  changedFiles: z.number().int().nullable(),
  requestedReviewers: z.array(reviewerSchema).max(100),
  requestedTeams: z.array(z.string().max(100)).max(100).optional(),
  mergeable: z.boolean().nullable().optional(),
  mergeableState: z.string().nullable().optional(),
  updatedAt: z.number().int(),
  openedAt: z.number().int().nullable(),
  closedAt: z.number().int().nullable(),
  mergedAt: z.number().int().nullable(),
  repositoryFullName: z.string().optional(),
})
export type PullRequestSnapshot = z.infer<typeof pullRequestSnapshotSchema>

const repositoryNameSchema = z.object({
  repository: z.object({ full_name: z.string().max(200).optional() }),
})

/** Returns undefined when the payload lacks the fields ordering needs (such as updated_at). */
export function extractPullRequestSnapshot(
  payload: unknown
): PullRequestSnapshot | undefined {
  const source = z.object({ pull_request: z.unknown() }).safeParse(payload)
  if (!source.success) return undefined
  const parsed = githubPullRequestSchema.safeParse(source.data.pull_request)
  if (!parsed.success) return undefined
  const name = repositoryNameSchema.safeParse(payload)
  return {
    ...parsed.data.snapshot,
    ...(name.success && name.data.repository.full_name
      ? { repositoryFullName: name.data.repository.full_name }
      : {}),
  }
}

export const reviewEventSchema = z.object({
  action: z.enum(['submitted', 'edited', 'dismissed']),
  review: githubReviewSchema,
  pull_request: z.object({ number: positiveId }).loose(),
})

export const storedReviewSchema = z.object({
  action: z.enum(['submitted', 'edited', 'dismissed']),
  pullRequestNumber: z.number().int().positive(),
  review: z.object({
    id: z.string(),
    login: z.string(),
    githubUserId: z.string().nullable(),
    bot: z.boolean(),
    state: z.enum(['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'DISMISSED']),
    submittedAt: z.number().int().nullable(),
  }),
  codePullRequest: pullRequestSnapshotSchema.optional(),
})
export type StoredReviewEvent = z.infer<typeof storedReviewSchema>

/** Reduces a signed review event; draft (PENDING) reviews and anonymous reviewers are dropped. */
export function extractReviewEvent(
  payload: unknown
): StoredReviewEvent | undefined {
  const parsed = reviewEventSchema.safeParse(payload)
  if (!parsed.success) return undefined
  const { review } = parsed.data
  if (!review.account || !isReviewState(review.state)) return undefined
  const snapshot = extractPullRequestSnapshot(payload)
  return {
    action: parsed.data.action,
    pullRequestNumber: parsed.data.pull_request.number,
    review: {
      id: review.id,
      login: review.account.login,
      githubUserId: review.account.githubUserId,
      bot: review.account.bot,
      state: review.state,
      submittedAt: review.submittedAt,
    },
    ...(snapshot ? { codePullRequest: snapshot } : {}),
  }
}

const storedCheckSchema = z.object({
  kind: pullRequestCheckKindSchema,
  externalId: z.string(),
  name: z.string(),
  headSha: z.string(),
  state: pullRequestCheckStateSchema,
  url: z.string().nullable().optional(),
  observedAt: z.number().int().nullable(),
  pullRequestNumbers: z.array(z.number().int().positive()).max(20),
})
export const storedCheckEventSchema = z.object({ check: storedCheckSchema })
export type StoredCheck = z.infer<typeof storedCheckSchema>

export function extractCheck(
  event: 'check_run' | 'check_suite',
  payload: unknown
): StoredCheck | undefined {
  const parsed =
    event === 'check_run'
      ? z.object({ check_run: githubCheckRunSchema }).safeParse(payload)
      : z.object({ check_suite: githubCheckSuiteSchema }).safeParse(payload)
  if (!parsed.success) return undefined
  return 'check_run' in parsed.data
    ? parsed.data.check_run
    : parsed.data.check_suite
}

/** Hosts whose deployment environment URLs are trusted as preview links. */
const PREVIEW_HOSTS = [
  { provider: 'vercel', suffix: '.vercel.app' },
  { provider: 'netlify', suffix: '.netlify.app' },
  { provider: 'cloudflare', suffix: '.pages.dev' },
  { provider: 'cloudflare', suffix: '.workers.dev' },
  { provider: 'amplify', suffix: '.amplifyapp.com' },
] as const
export type PreviewProvider = (typeof PREVIEW_HOSTS)[number]['provider']

/** Query strings and fragments are dropped: they can carry bypass tokens. */
export function classifyPreviewUrl(
  value: string
): { provider: PreviewProvider; url: string } | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname.toLowerCase()
  const match = PREVIEW_HOSTS.find(
    (entry) => host.endsWith(entry.suffix) && host.length > entry.suffix.length
  )
  if (!match) return null
  return { provider: match.provider, url: url.origin + url.pathname }
}

const deploymentStatusSchema = z.object({
  deployment: z.object({
    id: positiveId,
    sha: z.string().regex(/^[a-f0-9]{40,64}$/),
    environment: z.string().min(1).max(100),
  }),
  deployment_status: z.object({
    state: pullRequestPreviewStateSchema,
    environment_url: z.string().max(2000).nullable().optional(),
    updated_at: timestamp.optional(),
    created_at: timestamp.optional(),
  }),
})

export const storedDeploymentSchema = z.object({
  deployment: z.object({
    deploymentId: z.string(),
    sha: z.string(),
    environment: z.string(),
    state: pullRequestPreviewStateSchema,
    provider: z.enum(['vercel', 'netlify', 'cloudflare', 'amplify']).nullable(),
    url: z.string().nullable(),
    /** Validated https URL kept for development links, preview host or not. */
    linkUrl: z.string().nullable().optional(),
    updatedAt: z.number().int().nullable(),
  }),
})
export type StoredDeployment = z.infer<
  typeof storedDeploymentSchema
>['deployment']

/** An https URL without credentials, reduced to origin and path (no query or fragment). */
export function sanitizeDeploymentLinkUrl(value: string): string | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  return url.origin + url.pathname
}

/**
 * Every deployment is kept for development links. Only recognized preview
 * hosts populate `provider` and `url`, which feed the preview row; any other
 * valid https environment URL travels as `linkUrl`. An inactive deployment
 * without a URL is kept to retire the matching preview.
 */
export function extractDeployment(
  payload: unknown
): StoredDeployment | undefined {
  const parsed = deploymentStatusSchema.safeParse(payload)
  if (!parsed.success) return undefined
  const { deployment, deployment_status: status } = parsed.data
  const preview = status.environment_url
    ? classifyPreviewUrl(status.environment_url)
    : null
  const linkUrl = status.environment_url
    ? (preview?.url ?? sanitizeDeploymentLinkUrl(status.environment_url))
    : null
  return {
    deploymentId: String(deployment.id),
    sha: deployment.sha,
    environment: deployment.environment,
    state: status.state,
    provider: preview?.provider ?? null,
    url: preview?.url ?? null,
    linkUrl,
    updatedAt: status.updated_at ?? status.created_at ?? null,
  }
}

const installationActions = [
  'created',
  'deleted',
  'suspend',
  'unsuspend',
  'new_permissions_accepted',
] as const
export const installationEventSchema = z.object({
  action: z.enum(installationActions),
  installation: z.object({
    id: positiveId,
    permissions: z.record(z.string().max(100), z.string().max(40)).optional(),
    events: z.array(z.string().max(100)).max(200).optional(),
    suspended_at: timestamp.nullable().optional(),
  }),
})
export const storedInstallationSchema = z.object({
  action: z.enum(installationActions),
  permissions: z.record(z.string(), z.string()).optional(),
  events: z.array(z.string()).optional(),
  suspendedAt: z.number().int().nullable().optional(),
})
export type StoredInstallationEvent = z.infer<typeof storedInstallationSchema>

const repositoryRef = z.object({
  id: positiveId,
  full_name: z.string().max(200),
  private: z.boolean().optional(),
})
export const installationRepositoriesEventSchema = z.object({
  action: z.enum(['added', 'removed']),
  installation: z.object({ id: positiveId }),
  repositories_added: z.array(repositoryRef).max(2000).optional(),
  repositories_removed: z.array(repositoryRef).max(2000).optional(),
})
export const storedInstallationRepositoriesSchema = z.object({
  added: z.array(
    z.object({
      id: z.string(),
      fullName: z.string(),
      isPrivate: z.boolean().nullable(),
    })
  ),
  removed: z.array(z.object({ id: z.string() })),
})
export type StoredInstallationRepositories = z.infer<
  typeof storedInstallationRepositoriesSchema
>

const repositoryActions = [
  'renamed',
  'transferred',
  'archived',
  'unarchived',
  'edited',
  'privatized',
  'publicized',
  'deleted',
] as const
export const repositoryEventSchema = z.object({
  action: z.enum(repositoryActions),
  installation: z.object({ id: positiveId }),
  repository: z.object({
    id: positiveId,
    full_name: z.string().max(200),
    default_branch: z.string().max(255).optional(),
    private: z.boolean().optional(),
    archived: z.boolean().optional(),
  }),
  changes: z
    .object({ default_branch: z.unknown().optional() })
    .loose()
    .optional(),
})
export const storedRepositoryEventSchema = z.object({
  action: z.enum(repositoryActions),
  fullName: z.string(),
  defaultBranch: z.string().nullable(),
  isPrivate: z.boolean().nullable(),
  isArchived: z.boolean().nullable(),
  defaultBranchChanged: z.boolean(),
})
export type StoredRepositoryEvent = z.infer<typeof storedRepositoryEventSchema>

export const refEventSchema = z.object({
  ref: z.string().min(1).max(255),
  ref_type: z.string(),
})
export const issueCommentEventSchema = envelopeSchema.extend({
  action: z.string().optional(),
  issue: z.object({ id: positiveId, number: positiveId.optional() }),
  comment: z.object({ id: positiveId }).optional(),
})

/** Comment ids and timestamps only; the comment text is never read. */
export const prCommentEventSchema = z.object({
  action: z.enum(['created', 'edited', 'deleted']),
  comment: z.object({ id: positiveId }),
  issue: z
    .object({ number: positiveId, pull_request: z.unknown().optional() })
    .optional(),
  pull_request: z.object({ number: positiveId }).optional(),
})
export const storedCommentSchema = z.object({
  action: z.enum(['created', 'edited', 'deleted']),
  pullRequestNumber: z.number().int().positive(),
  commentId: z.string(),
  at: z.number().int(),
})
export type StoredCommentEvent = z.infer<typeof storedCommentSchema>

/** Returns undefined for comments on plain issues, which stay a receipt-only no-op. */
export function extractCommentEvent(
  event: 'issue_comment' | 'pull_request_review_comment',
  payload: unknown,
  receivedAt: number
): StoredCommentEvent | undefined {
  const parsed = prCommentEventSchema.safeParse(payload)
  if (!parsed.success) return undefined
  const number =
    event === 'issue_comment'
      ? parsed.data.issue?.pull_request !== undefined
        ? parsed.data.issue.number
        : undefined
      : parsed.data.pull_request?.number
  if (number === undefined) return undefined
  return {
    action: parsed.data.action,
    pullRequestNumber: number,
    commentId: String(parsed.data.comment.id),
    at: receivedAt,
  }
}
