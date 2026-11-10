import 'server-only'
import { projects } from '@/lib/clients/projects'

/** Reviews and findings of one Execution; errors are returned, not hidden. */
export async function loadExecutionReviews(orgId: string, executionId: string) {
  const [reviews, findings] = await Promise.all([
    projects.reviews.list(orgId, { execution: executionId }),
    projects.reviews.findings.list(orgId, { execution: executionId }),
  ])
  return { reviews, findings }
}

/** Reviews of every listed Execution plus the Run's findings, for the Brief view. */
export async function loadRunReviews(
  orgId: string,
  runId: string,
  executionIds: string[]
) {
  const [findings, ...reviews] = await Promise.all([
    projects.reviews.findings.list(orgId, { run: runId }),
    ...executionIds.map((id) =>
      projects.reviews.list(orgId, { execution: id })
    ),
  ])
  const failure = findings.error ?? reviews.find((r) => r.error)?.error ?? null
  return {
    error: failure,
    findings: findings.data ?? [],
    reviews: reviews.flatMap((result) => result.data ?? []),
  }
}
