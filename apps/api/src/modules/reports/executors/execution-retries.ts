import * as repository from '../reports.ai-repository.js'
import { executionFilter } from './execution-filter.js'
import { done, type ReportExecutor } from './types.js'

export const executionRetriesExecutor: ReportExecutor = async (context) => {
  const { filter, readable } = executionFilter(context)
  const found = await repository.retrieveAiRetries(
    context.tenantId,
    filter,
    readable
  )
  return done({
    rows: found.map((row) => ({
      issue: row.issueId,
      identifier: row.identifier,
      title: row.title,
      project: row.projectId,
      executions: row.executions,
      retries: row.retries,
      'quota-exhausted': row.quotaExhausted,
      failed: row.failed,
      killed: row.killed,
    })),
  })
}
