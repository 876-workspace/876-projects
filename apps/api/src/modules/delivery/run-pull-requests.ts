import type { RunListRow } from '@876/projects/contracts'

import { prisma } from '../../db/index.js'

type PullRequest = RunListRow['pullRequests'][number]

/**
 * The pull requests of each Run. One linked to the Issue alone belongs to that
 * Issue's newest Run, never to every Run of it.
 */
export async function runPullRequests(
  tenantId: string,
  runs: ReadonlyArray<{ id: string; issueId: string }>
): Promise<Map<string, PullRequest[]>> {
  if (runs.length === 0) return new Map()
  const issueIds = [...new Set(runs.map((run) => run.issueId))]
  const [links, newest] = await Promise.all([
    prisma.workItemDevelopmentLink.findMany({
      where: {
        tenantId,
        codePullRequestId: { not: null },
        OR: [
          { runId: { in: runs.map((run) => run.id) } },
          { runId: null, workItemId: { in: issueIds } },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        runId: true,
        workItemId: true,
        codePullRequest: {
          select: { id: true, number: true, url: true, state: true },
        },
      },
    }),
    prisma.run.findMany({
      where: {
        tenantId,
        issueId: { in: issueIds },
        status: { not: 'canceled' },
      },
      orderBy: { number: 'desc' },
      distinct: ['issueId'],
      select: { id: true, issueId: true },
    }),
  ])
  const newestOf = new Map(newest.map((run) => [run.issueId, run.id]))
  const byRun = new Map<string, Map<string, PullRequest>>()
  for (const { runId, workItemId, codePullRequest } of links) {
    const owner = runId ?? newestOf.get(workItemId)
    if (!owner || !codePullRequest) continue
    const found = byRun.get(owner) ?? new Map<string, PullRequest>()
    found.set(codePullRequest.id, codePullRequest)
    byRun.set(owner, found)
  }
  return new Map([...byRun].map(([id, found]) => [id, [...found.values()]]))
}
