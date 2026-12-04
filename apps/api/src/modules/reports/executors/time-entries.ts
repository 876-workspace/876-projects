import * as repository from '../reports.repository.js'
import type { ReportCells, ReportContext } from './types.js'
import { repositoryAccess, windowOfReport } from './types.js'

/** The time entries of a report scope and period, with Project and Issue names. */
export async function listTimeCells(
  context: ReportContext
): Promise<ReportCells[]> {
  const { scope } = context
  const entries = await repository.listReportTimeEntries(
    context.tenantId,
    {
      ...windowOfReport(context),
      ...(scope.type === 'project' ? { projectId: scope.id } : {}),
      ...(scope.type === 'user' ? { userId: scope.id } : {}),
    },
    repositoryAccess(context)
  )
  const [projects, issues] = await Promise.all([
    repository.listReportProjectNames(context.tenantId, [
      ...new Set(entries.map((entry) => entry.projectId)),
    ]),
    repository.listReportIssueIdentifiers(context.tenantId, [
      ...new Set(entries.flatMap((entry) => entry.issueId ?? [])),
    ]),
  ])
  const projectNames = new Map(projects.map((row) => [row.id, row.name]))
  const identifiers = new Map(issues.map((row) => [row.id, row.identifier]))

  return entries.map((entry) => {
    const minutes = entry.durationMinutes ?? 0
    return {
      id: entry.id,
      'started-at': Number(entry.startedAt),
      project: entry.projectId,
      'project-name': projectNames.get(entry.projectId) ?? entry.projectId,
      issue: entry.issueId,
      'issue-label': entry.issueId
        ? (identifiers.get(entry.issueId) ?? entry.issueId)
        : 'unassigned',
      user: entry.userId,
      minutes,
      billable: entry.billable,
      'billable-minutes': entry.billable ? minutes : 0,
      'non-billable-minutes': entry.billable ? 0 : minutes,
      'total-minutes': minutes,
    }
  })
}
