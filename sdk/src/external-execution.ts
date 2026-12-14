import { z } from 'zod'

export const EXTERNAL_WORK_SOURCE_PREFIX = 'external-work:'
export const externalWorkerHarnessSchema = z.enum([
  'codex-cloud',
  'claude-duet',
])
export type ExternalWorkerHarness = z.infer<typeof externalWorkerHarnessSchema>

export const EXTERNAL_WORKER_LABELS: Record<ExternalWorkerHarness, string> = {
  'codex-cloud': 'Codex cloud',
  'claude-duet': 'Claude Duet',
}

/** Comparison and display only. This never contacts GitHub or fetches a report. */
export function canonicalExternalPullRequest(input: string): string | null {
  try {
    const url = new URL(input)
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'github.com' ||
      url.port ||
      url.username ||
      url.password
    )
      return null
    const match =
      /^\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9_.-]{1,100})\/pull\/([1-9][0-9]{0,9})\/?$/.exec(
        url.pathname
      )
    if (!match) return null
    const [, owner, repo, number] = match
    return `https://github.com/${owner!.toLowerCase()}/${repo!.toLowerCase()}/pull/${number}`
  } catch {
    return null
  }
}

export const recordExternalExecutionSchema = z
  .strictObject({
    harness: externalWorkerHarnessSchema.describe(
      'External harness that supplied the work.'
    ),
    model: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe('Exact model name reported by the external worker.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Issue in the Run project. Supply an Issue or a Brief.'),
    briefId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Brief already on this Run. Supply a Brief or an Issue.'),
    parentExecutionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Optional parent orchestrator Execution in the same Run.'),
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
      .describe('GitHub pull request containing the external work.'),
    reportMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(40_000)
      .describe('Report to record as unverified evidence for review.'),
  })
  .refine((body) => body.issueId || body.briefId, {
    path: ['briefId'],
    message: 'Select a Brief or an Issue from this Run project.',
  })
export type RecordExternalExecutionInput = z.input<
  typeof recordExternalExecutionSchema
>
export type RecordExternalExecutionBody = z.output<
  typeof recordExternalExecutionSchema
>

export const externalExecutionEvidenceSchema = z.strictObject({
  harness: externalWorkerHarnessSchema,
  pullRequestUrl: z.string().url(),
  model: z.string().min(1),
  recordedByUserId: z.string().nullable(),
})
export type ExternalExecutionEvidence = z.infer<
  typeof externalExecutionEvidenceSchema
>

export function readExternalExecutionEvidence(
  sourceRef: string | null,
  identitySources: unknown
): ExternalExecutionEvidence | null {
  if (
    !sourceRef?.startsWith(EXTERNAL_WORK_SOURCE_PREFIX) ||
    !identitySources ||
    typeof identitySources !== 'object' ||
    !('externalWork' in identitySources)
  )
    return null
  const evidence = externalExecutionEvidenceSchema.safeParse(
    identitySources.externalWork
  )
  if (
    !evidence.success ||
    canonicalExternalPullRequest(evidence.data.pullRequestUrl) !==
      evidence.data.pullRequestUrl ||
    sourceRef !== EXTERNAL_WORK_SOURCE_PREFIX + evidence.data.pullRequestUrl
  )
    return null
  return evidence.data
}
