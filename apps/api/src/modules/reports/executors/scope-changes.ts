import {
  assertHistory,
  earliestEventAt,
  listScopeChanges,
} from '../../statistics/datasets/issue-history.js'
import { done, windowOfReport, type ReportExecutor } from './types.js'

export const scopeChangesExecutor: ReportExecutor = async (context) => {
  assertHistory(
    await earliestEventAt(context.tenantId),
    windowOfReport(context)
  )
  const [added, removed] = await Promise.all([
    listScopeChanges(context, 'added'),
    listScopeChanges(context, 'removed'),
  ])
  return done({
    rows: (
      [
        ['added', added],
        ['removed', removed],
      ] as const
    ).flatMap(([direction, records]) =>
      records.map((record) => ({
        direction,
        id: record.id,
        identifier: record.identifier,
        title: record.title,
        project: record.projectId,
        'project-name': record.projectName,
        'changed-at': record.changedAt,
      }))
    ),
  })
}
