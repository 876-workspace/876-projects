import * as repository from './delivery.repository.js'
import * as takeover from './delivery.takeover-repository.js'

/**
 * The Issue a Brief's work belongs to, in one order for the Brief's context and
 * for a launch with it: the first Issue of its phase, else the Issue the Brief
 * names, else the Issue of the Brief's own Run, else the given Run's.
 */
export async function resolveBriefIssueId(
  tenantId: string,
  brief: { phaseId?: string | null; runId?: string | null },
  run: { id: string; issueId: string } | null,
  namedIssueId?: string | null
): Promise<string | null> {
  if (brief.phaseId) {
    const phase = await takeover.retrievePhase(tenantId, brief.phaseId)
    const issueIds = phase?.issues.map((link) => link.issueId) ?? []
    if (issueIds.length) {
      const live = await takeover.listIssueSummaries(tenantId, issueIds)
      const first = issueIds.find((id) => live.some((row) => row.id === id))
      if (first) return first
    }
  }
  if (namedIssueId) return namedIssueId
  const own =
    brief.runId && brief.runId !== run?.id
      ? await repository.retrieveRun(tenantId, brief.runId)
      : run
  return own?.issueId ?? run?.issueId ?? null
}
