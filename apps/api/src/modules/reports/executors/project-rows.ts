import {
  inProjects,
  listIssueRecords,
} from '../../statistics/datasets/issues.js'
import type { IssuePredicate } from '../../statistics/datasets/issues.js'
import type { ReportContext } from './types.js'

/** Open or overdue Issues of the given Projects, counted per Project. */
export async function countByProject(
  context: ReportContext,
  predicate: IssuePredicate,
  projectIds: readonly string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (projectIds.length === 0) return counts
  const records = await listIssueRecords(
    // A Team scope selects Projects by lead Team, not Issues by their Team.
    { ...context, scope: { type: 'organization' } },
    predicate,
    [inProjects(projectIds)]
  )
  for (const record of records)
    counts.set(record.projectId!, (counts.get(record.projectId!) ?? 0) + 1)
  return counts
}
