import { listIssueRecords } from '../../statistics/datasets/issues.js'
import { issueCells } from './issue-cells.js'
import { done, type ReportExecutor } from './types.js'

const DAY_SECONDS = 86_400

export const overdueIssuesExecutor: ReportExecutor = async (context) => {
  const records = await listIssueRecords(context, 'overdue')
  return done({
    rows: records.map((record) => ({
      ...issueCells(record),
      'days-overdue': Math.floor((context.now - record.dueDate!) / DAY_SECONDS),
    })),
  })
}
