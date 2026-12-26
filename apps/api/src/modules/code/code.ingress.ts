import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { mergedPullRequestSchema } from '../development-links/index.js'
import {
  referencesFromBody,
  referencesFromCommit,
  referencesSchema,
} from '../development-links/magic-words.js'
import {
  parseSmartCommitCommands,
  smartCommitCommandsSchema,
} from '../development-links/smart-commits.js'
import { extractTeamNewKeys } from '../development-links/team-new.js'
import { pullRequestChangeSchema } from '../external-work-items/index.js'
import {
  envelopeSchema,
  extractCheck,
  extractCommentEvent,
  extractDeployment,
  extractPullRequestSnapshot,
  extractReviewEvent,
  installationEventSchema,
  installationRepositoriesEventSchema,
  issueCommentEventSchema,
  refEventSchema,
  repositoryEventSchema,
} from './code.events.js'
import { agentMarkSchema, commitAgentMark } from './code.agent-marks.js'
import * as repository from './code.repository.js'
import { z } from 'zod'
import { nowUnixSeconds } from '../../platform/timestamps.js'

/** Matches the raw body parser and the serverless request limit. GitHub can send up to 25 MB, so larger deliveries still need reconcile. */
export const MAX_WEBHOOK_BYTES = 4 * 1024 * 1024

/** Constant-time HMAC check over the exact raw bytes. */
export function verifyGitHubWebhook(
  body: Buffer,
  signature: string,
  secret: string
) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature) || !secret) return false
  const expected = createHmac('sha256', secret).update(body).digest('hex')
  return timingSafeEqual(
    Buffer.from(signature.slice(7), 'hex'),
    Buffer.from(expected, 'hex')
  )
}

/** Keep queued receipts minimal: identifiers replace raw PR bodies and commit messages. */
function withoutRawText<T extends { pull_request: { body?: string | null } }>(
  event: T
): T {
  const { body, ...pullRequest } = event.pull_request
  // The body is parsed once, here, and only {identifier, tier, source} survives.
  const references = referencesFromBody(body)
  const teamNewKeys = extractTeamNewKeys(body)
  return {
    ...event,
    pull_request: {
      ...pullRequest,
      ...(references.length ? { references } : {}),
      ...(teamNewKeys.length ? { teamNewKeys } : {}),
    },
  }
}

const issueEventSchema = envelopeSchema.extend({
  issue: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
})
const pushEventSchema = envelopeSchema.extend({
  ref: z.string().regex(/^refs\/heads\/.{1,255}$/),
  deleted: z.boolean(),
  created: z.boolean().optional(),
  sender: z
    .object({
      id: z.number().int().positive().refine(Number.isSafeInteger).optional(),
    })
    .optional(),
  /** The verified pusher. Corroborates, never replaces, the commit author. */
  pusherGithubUserId: z.string().nullable().optional(),
  commits: z
    .array(
      z.object({
        id: z.string(),
        url: z.url(),
        // Raw messages are reduced to a title and extracted identifiers
        // before the receipt is queued.
        message: z.string().optional(),
        title: z.string().max(200).optional(),
        references: referencesSchema.optional(),
        smartCommands: smartCommitCommandsSchema.optional(),
        agentMark: agentMarkSchema.optional(),
        authorGithubUserId: z.string().nullable().optional(),
        authorGithubLogin: z.string().max(100).nullable().optional(),
        author: z
          .object({
            id: z
              .number()
              .int()
              .positive()
              .refine(Number.isSafeInteger)
              .optional(),
            // GitHub push commits normally carry the login, not the id.
            username: z.string().min(1).max(100).optional(),
          })
          .optional(),
      })
    )
    .max(100)
    .optional(),
})
export { pushEventSchema }

export const GITHUB_EVENTS = [
  'issues',
  'pull_request',
  'push',
  'create',
  'delete',
  'installation',
  'installation_repositories',
  'repository',
  'pull_request_review',
  'check_run',
  'check_suite',
  'deployment_status',
  'issue_comment',
  'pull_request_review_comment',
] as const
export type GitHubEvent = (typeof GITHUB_EVENTS)[number]
export const isGitHubEvent = (
  value: string | undefined
): value is GitHubEvent =>
  (GITHUB_EVENTS as readonly string[]).includes(value ?? '')

/** invalid: reject (400). ignored: acknowledged without a receipt. */
export type IngestOutcome = 'queued' | 'ignored' | 'invalid'

const json = (value: unknown) => value as Prisma.InputJsonObject
const ids = (value: z.infer<typeof envelopeSchema>) =>
  [String(value.installation.id), String(value.repository.id)] as const

/**
 * Reduces one signed delivery to a minimal receipt. Extraction happens here, at
 * receipt: PR bodies, commit messages, review text and comment text are never
 * queued or stored.
 */
export async function ingestGitHubEvent(
  event: GitHubEvent,
  deliveryId: string,
  payload: unknown
): Promise<IngestOutcome> {
  if (event === 'push') {
    const parsed = pushEventSchema.safeParse(payload)
    if (!parsed.success) return 'invalid'
    const senderGithubUserId = parsed.data.sender?.id
      ? String(parsed.data.sender.id)
      : null
    const {
      sender: _sender,
      pusherGithubUserId: _pusher,
      ...restPush
    } = parsed.data
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(parsed.data),
      parsed.data.ref.slice('refs/heads/'.length),
      json({
        ...restPush,
        commits: parsed.data.commits?.map((commit) => {
          const smartCommands = parseSmartCommitCommands(commit.message ?? '')
          // Only the commit's own author data is used. The pusher is never
          // substituted: a linked pusher must not act for someone else's commits.
          const authorGithubUserId = commit.author?.id
            ? String(commit.author.id)
            : null
          const authorGithubLogin = commit.author?.username ?? null
          const agentMark = commitAgentMark(commit.message)
          return {
            id: commit.id,
            url: commit.url,
            title: (commit.message ?? '').split('\n', 1)[0]?.slice(0, 200),
            references: referencesFromCommit(commit.message),
            ...(agentMark ? { agentMark } : {}),
            ...(smartCommands.length > 0 ? { smartCommands } : {}),
            ...(authorGithubUserId ? { authorGithubUserId } : {}),
            ...(!authorGithubUserId && authorGithubLogin
              ? { authorGithubLogin }
              : {}),
          }
        }),
        ...(senderGithubUserId
          ? { pusherGithubUserId: senderGithubUserId }
          : {}),
      }),
      'push-updated'
    )
    return 'queued'
  }
  if (event === 'create' || event === 'delete') {
    // Branch creation and deletion reuse the push path; tags are not tracked.
    const ref = refEventSchema.safeParse(payload)
    const envelope = envelopeSchema.safeParse(payload)
    if (!ref.success || !envelope.success) return 'invalid'
    if (ref.data.ref_type !== 'branch') return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(envelope.data),
      ref.data.ref,
      json({
        ...envelope.data,
        ref: `refs/heads/${ref.data.ref}`,
        deleted: event === 'delete',
        created: event === 'create',
      }),
      'push-updated'
    )
    return 'queued'
  }
  if (event === 'pull_request') {
    const snapshot = extractPullRequestSnapshot(payload)
    const extra = snapshot ? { codePullRequest: snapshot } : {}
    const merged = mergedPullRequestSchema.safeParse(payload)
    if (merged.success) {
      await repository.enqueueWebhook(
        deliveryId,
        String(merged.data.installation.id),
        String(merged.data.repository.id),
        String(merged.data.pull_request.number),
        json({ ...withoutRawText(merged.data), ...extra })
      )
      return 'queued'
    }
    const changed = pullRequestChangeSchema.safeParse(payload)
    if (!changed.success) return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      String(changed.data.installation.id),
      String(changed.data.repository.id),
      String(changed.data.pull_request.number),
      json({ ...withoutRawText(changed.data), ...extra }),
      'pull-request-updated'
    )
    return 'queued'
  }
  if (event === 'pull_request_review') {
    const envelope = envelopeSchema.safeParse(payload)
    if (!envelope.success) return 'invalid'
    const review = extractReviewEvent(payload)
    if (!review) return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(envelope.data),
      String(review.pullRequestNumber),
      json(review),
      'pull-request-review'
    )
    return 'queued'
  }
  if (event === 'check_run' || event === 'check_suite') {
    const envelope = envelopeSchema.safeParse(payload)
    if (!envelope.success) return 'invalid'
    const check = extractCheck(event, payload)
    if (!check) return 'invalid'
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(envelope.data),
      check.externalId,
      json({ check }),
      'check'
    )
    return 'queued'
  }
  if (event === 'deployment_status') {
    const envelope = envelopeSchema.safeParse(payload)
    if (!envelope.success) return 'invalid'
    const deployment = extractDeployment(payload)
    if (!deployment) return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(envelope.data),
      deployment.deploymentId,
      json({ deployment }),
      'deployment-status'
    )
    return 'queued'
  }
  if (event === 'installation') {
    const parsed = installationEventSchema.safeParse(payload)
    if (!parsed.success) return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      String(parsed.data.installation.id),
      '0',
      parsed.data.action,
      json({
        action: parsed.data.action,
        permissions: parsed.data.installation.permissions,
        events: parsed.data.installation.events,
        suspendedAt: parsed.data.installation.suspended_at,
      }),
      'installation'
    )
    return 'queued'
  }
  if (event === 'installation_repositories') {
    const parsed = installationRepositoriesEventSchema.safeParse(payload)
    if (!parsed.success) return 'invalid'
    await repository.enqueueWebhook(
      deliveryId,
      String(parsed.data.installation.id),
      '0',
      parsed.data.action,
      json({
        added: (parsed.data.repositories_added ?? []).map((entry) => ({
          id: String(entry.id),
          fullName: entry.full_name,
          isPrivate: entry.private ?? null,
        })),
        removed: (parsed.data.repositories_removed ?? []).map((entry) => ({
          id: String(entry.id),
        })),
      }),
      'installation-repositories'
    )
    return 'queued'
  }
  if (event === 'repository') {
    const parsed = repositoryEventSchema.safeParse(payload)
    if (!parsed.success) return 'ignored'
    await repository.enqueueWebhook(
      deliveryId,
      String(parsed.data.installation.id),
      String(parsed.data.repository.id),
      parsed.data.action,
      json({
        action: parsed.data.action,
        fullName: parsed.data.repository.full_name,
        defaultBranch: parsed.data.repository.default_branch ?? null,
        isPrivate: parsed.data.repository.private ?? null,
        isArchived: parsed.data.repository.archived ?? null,
        defaultBranchChanged: Boolean(parsed.data.changes?.default_branch),
      }),
      'repository'
    )
    return 'queued'
  }
  if (event === 'issue_comment' || event === 'pull_request_review_comment') {
    // Only metadata is kept: comment ids and times for PR counts. Bodies are
    // never read here. Plain issue comments carry ids only; sync fetches the
    // body later when the repository policy allows it.
    const envelope = envelopeSchema.safeParse(payload)
    if (!envelope.success) return 'invalid'
    const comment = extractCommentEvent(event, payload, nowUnixSeconds())
    if (!comment) {
      const issue = issueCommentEventSchema.safeParse(payload)
      if (!issue.success) return 'invalid'
      await repository.enqueueWebhook(
        deliveryId,
        ...ids(issue.data),
        String(issue.data.issue.id),
        // Ids only: the body is fetched at processing time and only when
        // the repository has sync enabled.
        issue.data.comment
          ? json({
              action: issue.data.action ?? 'created',
              commentId: String(issue.data.comment.id),
              issueNumber: issue.data.issue.number,
            })
          : undefined,
        'issue-comment'
      )
      return 'queued'
    }
    await repository.enqueueWebhook(
      deliveryId,
      ...ids(envelope.data),
      String(comment.pullRequestNumber),
      json(comment),
      'pull-request-comment'
    )
    return 'queued'
  }
  const parsed = issueEventSchema.safeParse(payload)
  if (!parsed.success) return 'invalid'
  await repository.enqueueWebhook(
    deliveryId,
    ...ids(parsed.data),
    String(parsed.data.issue.id)
  )
  return 'queued'
}
