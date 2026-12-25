import { z } from 'zod'
import { referencesSchema } from './magic-words.js'
import * as repository from './development-links.repository.js'
import * as tenants from '../tenants/index.js'

const shaSchema = z.string().regex(/^[a-f0-9]{40,64}$/)

export const mergedPullRequestSchema = z.object({
  action: z.literal('closed'),
  installation: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  repository: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  pull_request: z.object({
    number: z.number().int().positive().refine(Number.isSafeInteger),
    merged: z.literal(true),
    html_url: z.url(),
    title: z.string().optional(),
    body: z.string().nullable().optional(),
    references: referencesSchema.optional(),
    teamNewKeys: z.array(z.string()).max(20).optional(),
    draft: z.boolean().optional(),
    merge_commit_sha: shaSchema,
    head: z.object({ sha: shaSchema, ref: z.string().optional() }),
    // Captured when the signed envelope carries it. Receipts enqueued
    // before this field existed parse without it and must never gain a
    // fabricated base revision downstream.
    base: z.object({ sha: shaSchema, ref: z.string().optional() }).optional(),
  }),
})

export type MergedPullRequestEvent = z.infer<typeof mergedPullRequestSchema>

export class SignedMergeRepositoryMismatchError extends Error {
  constructor() {
    super('Signed merge does not match the connected repository')
    this.name = 'SignedMergeRepositoryMismatchError'
  }
}

export async function reconcileSignedMerge(
  tenantId: string,
  repositoryId: string,
  fullName: string,
  payload: unknown
) {
  const event = mergedPullRequestSchema.parse(payload)
  const pr = event.pull_request
  const expectedUrl = `https://github.com/${fullName}/pull/${pr.number}`
  if (pr.html_url !== expectedUrl)
    throw new SignedMergeRepositoryMismatchError()
  const applied = await repository.applyMergedPullRequest(
    tenantId,
    repositoryId,
    expectedUrl,
    pr.head.sha,
    pr.merge_commit_sha,
    pr.base?.sha
  )
  if (applied.doneIssueIds.length > 0) {
    const organizationId = await tenants.resolveOrganizationId(tenantId)
    if (organizationId) {
      const { advanceForDeliverySafely } = await import('../issues/index.js')
      await advanceForDeliverySafely(
        organizationId,
        applied.doneIssueIds,
        'done',
        { type: 'system', id: 'github-merge' }
      )
      const { closeRunsForIssuesSafely } =
        await import('../delivery/delivery.run-auto-close.js')
      await closeRunsForIssuesSafely(organizationId, applied.doneIssueIds)
    }
  }
  // A cloud agent's work can ship without the agent ever saying so.
  const { settleHandoffsSafely } = await import('../work-handoffs/index.js')
  await settleHandoffsSafely({ tenantId, pullRequestUrl: expectedUrl })
  // Explicitly linked Runs drive post-merge Docs reconciliation. Links
  // without a Run stay link-only; deduplication keeps one Docs call per Run.
  const runIds = [
    ...new Set(
      applied.runIds.filter((runId): runId is string => runId !== null)
    ),
  ]
  return { updated: applied.updated, runIds, event }
}
