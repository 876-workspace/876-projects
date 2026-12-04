import { listIssueRecords } from '../../statistics/datasets/issues.js'
import { issueCells } from './issue-cells.js'
import { done, type ReportExecutor } from './types.js'

/** Seconds from `start` to `end`, or `null` when there is nothing to measure. */
const elapsed = (start: number | null, end: number | null) =>
  start === null || end === null || end < start ? null : end - start

export const issueCycleTimeExecutor: ReportExecutor = async (context) => {
  const records = await listIssueRecords(context, 'completed')
  return done({
    rows: records.map((record) => ({
      ...issueCells(record),
      'cycle-time-seconds': elapsed(record.startedAt, record.completedAt),
      'lead-time-seconds': elapsed(record.createdAt, record.completedAt),
    })),
  })
}
