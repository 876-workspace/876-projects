import { z } from 'zod'
import {
  canonicalExternalPullRequest,
  externalWorkerHarnessSchema,
} from './external-execution.js'
import { createListSchema } from './list-schema.js'
import { checksRollupSchema, reviewRollupSchema } from './types/code.js'

/** The most one read returns, newest activity first. */
export const OUTSIDE_PULL_REQUEST_LIST_MAX = 50

/**
 * How an outside agent is known: set by a person or orchestrator, the handoff
 * that holds the work, or a mark in the pull request text or a commit trailer.
 */
export const OUTSIDE_AGENT_SOURCES = [
  'set',
  'handoff',
  'mark',
  'unknown',
] as const
export const outsideAgentSourceSchema = z.enum(OUTSIDE_AGENT_SOURCES)
export type OutsideAgentSource = z.infer<typeof outsideAgentSourceSchema>

/** An open pull request that nothing in 876 made. */
export const outsidePullRequestSchema = z.strictObject({
  object: z.literal('projects.outside-pull-request'),
  title: z.string(),
  url: z.string(),
  /** `owner/name`. */
  repository: z.string(),
  number: z.number().int().positive(),
  agent: externalWorkerHarnessSchema,
  agentName: z.string(),
  model: z.string().nullable(),
  agentSource: outsideAgentSourceSchema,
  issueKeys: z.array(z.string()),
  draft: z.boolean(),
  checksState: checksRollupSchema,
  reviewState: reviewRollupSchema,
  openedAt: z.number().int().nullable(),
  lastActivityAt: z.number().int(),
  /** The open handoff whose work this is; it is shown there. */
  handoffId: z.string().nullable(),
  handoffPosition: z.number().int().positive().nullable(),
})
export type OutsidePullRequest = z.infer<typeof outsidePullRequestSchema>

export const outsidePullRequestListSchema = createListSchema(
  outsidePullRequestSchema
)
export type OutsidePullRequestList = z.infer<
  typeof outsidePullRequestListSchema
>

export type ListOutsidePullRequestsQuery = {
  /** Project ID or key. */
  projectId?: string
}

/** Names the agent, model and Issue of an outside pull request by hand. */
export const identifyOutsidePullRequestSchema = z.strictObject({
  pullRequestUrl: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .transform((url, context) => {
      const canonical = canonicalExternalPullRequest(url)
      if (canonical) return canonical
      context.addIssue({
        code: 'custom',
        message: 'Enter a GitHub pull request URL.',
      })
      return z.NEVER
    })
    // TODO(guidance): describe the pull request URL parameter.
    .describe('GitHub pull request URL.'),
  // TODO(guidance): describe the agent parameter.
  agent: externalWorkerHarnessSchema.describe('Outside agent key.'),
  // TODO(guidance): describe the model parameter.
  model: z.string().trim().min(1).max(120).optional().describe('Model name.'),
  // TODO(guidance): describe the Issue parameter.
  issue: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Issue key or ID.'),
})
export type IdentifyOutsidePullRequestInput = z.input<
  typeof identifyOutsidePullRequestSchema
>
export type IdentifyOutsidePullRequestBody = z.output<
  typeof identifyOutsidePullRequestSchema
>

/** Open, not a draft, and no person has decided on it yet. */
export function outsidePullRequestWaitsForReview(
  pullRequest: Pick<OutsidePullRequest, 'draft' | 'reviewState'>
): boolean {
  return (
    !pullRequest.draft &&
    (pullRequest.reviewState === 'NONE' ||
      pullRequest.reviewState === 'PENDING')
  )
}

/** The orchestrator's line about outside pull requests; null when none wait. */
export function outsidePullRequestsLine(
  pullRequests: readonly Pick<
    OutsidePullRequest,
    'draft' | 'reviewState' | 'number'
  >[]
): string | null {
  const numbers = pullRequests
    .filter(outsidePullRequestWaitsForReview)
    .map(({ number }) => `#${number}`)
  if (!numbers.length) return null
  const subject =
    numbers.length === 1
      ? '1 pull request from outside agents waits'
      : `${numbers.length} pull requests from outside agents wait`
  return `${subject} for review: ${numbers.join(', ')}`
}
