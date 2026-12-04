import { listIssueRecords } from '../../statistics/datasets/issues.js'
import { issueCells } from './issue-cells.js'
import { done, type ReportExecutor } from './types.js'

export const issueSummaryExecutor: ReportExecutor = async (context) => {
  const records = await listIssueRecords(
    context,
    context.window ? 'created' : 'all'
  )
  return done({
    rows: records.map((record) => ({ ...issueCells(record), issues: 1 })),
  })
}
