import { requiredEquality } from '@876/projects/reports'

import { listIssueRecords } from '../../statistics/datasets/issues.js'
import { issueCells } from './issue-cells.js'
import { done, type ReportExecutor } from './types.js'

export const issueDetailsExecutor: ReportExecutor = async (context) => {
  const completed =
    requiredEquality(context.query.filters, 'status-category') === 'completed'
  const records = await listIssueRecords(
    context,
    context.window ? (completed ? 'completed' : 'created') : 'all'
  )
  return done({ rows: records.map(issueCells) })
}
