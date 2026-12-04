import {
  listIssueBlockers,
  listIssueRecords,
} from '../../statistics/datasets/issues.js'
import { issueCells } from './issue-cells.js'
import { done, type ReportExecutor } from './types.js'

export const blockedIssuesExecutor: ReportExecutor = async (context) => {
  const records = await listIssueRecords(context, 'blocked')
  const blockers = await listIssueBlockers(
    context,
    records.map((record) => record.id)
  )
  return done({
    rows: records.map((record) => {
      const own = blockers.filter((blocker) => blocker.issueId === record.id)
      return {
        ...issueCells(record),
        // Blockers the caller may not read are counted but never named.
        blockers: own
          .filter((blocker) => blocker.readable)
          .map((blocker) => blocker.identifier)
          .join(', '),
        'blocker-count': own.length,
      }
    }),
  })
}
