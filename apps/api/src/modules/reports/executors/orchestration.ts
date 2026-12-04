import * as repository from '../reports.ai-repository.js'
import { executionFilter } from './execution-filter.js'
import { listUsageCells } from './usage-rows.js'
import { done, type ReportCells, type ReportExecutor } from './types.js'

const SUMMED = [
  'executions',
  'orchestrator',
  'implementer',
  'reviewer',
  'researcher',
  'verifier',
  'completed',
  'failed',
  'final-reports',
] as const

export const orchestrationExecutor: ReportExecutor = async (context) => {
  const { filter, readable } = executionFilter(context)
  const [totals, models, harnesses] = await Promise.all([
    repository.retrieveAiOrchestration(context.tenantId, filter, readable),
    listUsageCells(context, 'model', true),
    listUsageCells(context, 'harness', true),
  ])
  const section = (name: string, rows: ReportCells[]) =>
    rows.map((row) => ({ ...row, section: name }))
  return done({
    rows: [...section('model', models), ...section('harness', harnesses)],
    // Each execution appears once per section, so column sums use one section.
    totals: (rows) => {
      const first = rows.some((row) => row.section === 'model')
        ? 'model'
        : 'harness'
      const sums = Object.fromEntries(
        SUMMED.map((key) => [
          key,
          rows
            .filter((row) => row.section === first)
            .reduce((sum, row) => sum + Number(row[key] ?? 0), 0),
        ])
      )
      return {
        ...sums,
        runs: totals.runs,
        'child-executions': totals.childExecutions,
        'average-children-per-orchestrator':
          totals.averageChildrenPerOrchestrator,
      }
    },
  })
}
