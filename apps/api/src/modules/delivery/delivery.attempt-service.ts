import type { Run } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { listRunAttemptEvidence } from './delivery.attempt-repository.js'

type Attempt = NonNullable<Run['attempts']>[number]
type Evidence = Awaited<ReturnType<typeof listRunAttemptEvidence>>

export function deriveRunAttempts(
  runIds: string[],
  evidence: Evidence
): Map<string, Attempt[]> {
  const result = new Map(runIds.map((id) => [id, [] as Attempt[]]))
  const counts = new Map<string, Map<string, number>>()
  const ordered = [...evidence].sort((a, b) =>
    a.createdAt < b.createdAt
      ? -1
      : a.createdAt > b.createdAt
        ? 1
        : a.id.localeCompare(b.id)
  )
  for (const execution of ordered) {
    const attempts = result.get(execution.runId)
    if (!attempts || !execution.assignedIssueId) continue
    let issueCounts = counts.get(execution.runId)
    if (!issueCounts) counts.set(execution.runId, (issueCounts = new Map()))
    const number = (issueCounts.get(execution.assignedIssueId) ?? 0) + 1
    issueCounts.set(execution.assignedIssueId, number)
    const report = [...execution.reports]
      .filter(
        (item) =>
          item.result === 'partial' ||
          item.result === 'completed' ||
          item.result === 'failed'
      )
      .sort((a, b) => b.sequence - a.sequence)[0]
    const outcome = report?.result
    attempts.push({
      issueId: execution.assignedIssueId,
      executionId: execution.id,
      number,
      outcome:
        // A launch cancelled before it started never ran, whatever a report says.
        execution.status === 'canceled' && execution.startedAt === null
          ? 'canceled'
          : outcome === 'partial' ||
              outcome === 'completed' ||
              outcome === 'failed'
            ? outcome
            : null,
      briefId: execution.briefId,
      briefRevision: execution.briefRevision?.revision ?? null,
    })
  }
  return result
}

export async function readRunAttempts(
  tenantId: string,
  runIds: string[],
  tx?: Prisma.TransactionClient
) {
  if (!runIds.length) return new Map<string, Attempt[]>()
  return deriveRunAttempts(
    runIds,
    await listRunAttemptEvidence(tenantId, runIds, tx)
  )
}
