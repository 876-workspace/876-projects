import * as repository from '../reports.ai-repository.js'
import { executionFilter } from './execution-filter.js'
import { done, type ReportExecutor } from './types.js'

const seconds = (value: bigint | number | null) =>
  value === null ? null : Number(value)

export const executionDetailsExecutor: ReportExecutor = async (context) => {
  const { filter, readable } = executionFilter(context)
  const found = await repository.listAiExecutions(
    context.tenantId,
    filter,
    readable
  )
  return done({
    rows: found.map((row) => {
      const startedAt = seconds(row.startedAt)
      const finishedAt = seconds(row.finishedAt)
      return {
        id: row.id,
        'created-at': Number(row.createdAt),
        status: row.status,
        role: row.role,
        model: row.modelKey,
        harness: row.harnessKey,
        route: row.routeKey,
        project: row.projectId,
        issue: row.identifier,
        run: row.runId,
        'started-at': startedAt,
        'finished-at': finishedAt,
        'duration-seconds':
          startedAt === null || finishedAt === null || finishedAt < startedAt
            ? null
            : finishedAt - startedAt,
        accepted: row.accepted,
        result: row.reportResult,
      }
    }),
  })
}
