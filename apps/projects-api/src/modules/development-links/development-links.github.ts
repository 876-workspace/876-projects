import { z } from 'zod'
import * as repository from './development-links.repository.js'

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
    merge_commit_sha: z.string().regex(/^[a-f0-9]{40,64}$/),
    head: z.object({ sha: z.string().regex(/^[a-f0-9]{40,64}$/) }),
  }),
})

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
    throw new Error('Signed merge does not match the connected repository')
  return repository.applyMergedPullRequest(
    tenantId,
    repositoryId,
    expectedUrl,
    pr.head.sha,
    pr.merge_commit_sha
  )
}
