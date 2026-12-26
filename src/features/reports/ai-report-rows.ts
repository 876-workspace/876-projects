import type { AiDeliveryUsageRow, UsageCashState } from '@876/projects'
import type { CellValue, ReportResult } from '@876/projects/reports'

const text = (value: CellValue | undefined) =>
  typeof value === 'string' ? value : null
const count = (value: CellValue | undefined) =>
  typeof value === 'number' ? value : 0
/** Unlike `count`, a figure that nobody reported stays unknown. */
const known = (value: CellValue | undefined) =>
  typeof value === 'number' ? value : null
const CASH_STATES: ReadonlySet<unknown> = new Set<UsageCashState>([
  'none',
  'billed',
  'estimated',
  'mixed',
])
const cashStateOf = (value: CellValue | undefined): UsageCashState =>
  CASH_STATES.has(value) ? (value as UsageCashState) : 'unknown'

const camel = (key: string) =>
  key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())

/** The overview figures an execution summary carries beside its record count. */
export function overviewTotals(result: ReportResult): Record<string, number> {
  return Object.fromEntries(
    Object.entries(result.totals[0]?.cells ?? {}).flatMap(([key, value]) =>
      key !== 'records' && typeof value === 'number'
        ? [[camel(key), value]]
        : []
    )
  )
}

export function toUsageRow({
  cells,
}: ReportResult['rows'][number]): AiDeliveryUsageRow {
  const duration = cells['average-duration-ms']
  return {
    key: String(cells.key),
    label: String(cells.label),
    requested: cells.requested === true,
    executions: count(cells.executions),
    orchestrator: count(cells.orchestrator),
    implementer: count(cells.implementer),
    reviewer: count(cells.reviewer),
    researcher: count(cells.researcher),
    verifier: count(cells.verifier),
    completed: count(cells.completed),
    failed: count(cells.failed),
    finalReports: count(cells['final-reports']),
    averageDurationMs: typeof duration === 'number' ? duration : null,
    distinctRuns: count(cells['distinct-runs']),
    distinctIssues: count(cells['distinct-issues']),
    inputTokens: known(cells['input-tokens']),
    cachedInputTokens: known(cells['cached-input-tokens']),
    outputTokens: known(cells['output-tokens']),
    reasoningTokens: known(cells['reasoning-tokens']),
    apiValue: text(cells['api-value']),
    currency: text(cells.currency),
    unpricedRequests: count(cells['unpriced-requests']),
    cash: text(cells.cash),
    cashCurrency: text(cells['cash-currency']),
    cashState: cashStateOf(cells['cash-state']),
    unknownFundingRequests: count(cells['unknown-funding-requests']),
    restricted: cells.restricted === true,
  }
}

export function toOrchestration(result: ReportResult) {
  const totals = result.totals[0]?.cells ?? {}
  const section = (name: string) =>
    result.rows.filter((row) => row.cells.section === name).map(toUsageRow)
  return {
    totals: {
      executions: count(totals.executions),
      runs: count(totals.runs),
      childExecutions: count(totals['child-executions']),
      averageChildrenPerOrchestrator: count(
        totals['average-children-per-orchestrator']
      ),
    },
    models: section('model'),
    harnesses: section('harness'),
  }
}

export function toRetryRows(result: ReportResult) {
  return result.rows.map(({ cells }) => ({
    issueId: String(cells.issue ?? cells.identifier),
    identifier: String(cells.identifier),
    title: String(cells.title),
    executions: count(cells.executions),
    retries: count(cells.retries),
    quotaExhausted: count(cells['quota-exhausted']),
    failed: count(cells.failed),
    killed: count(cells.killed),
  }))
}

export function toResultRows(result: ReportResult) {
  return result.rows.map(({ cells }) => ({
    role: text(cells.role) ?? 'unknown role',
    modelKey: text(cells.model),
    harnessKey: text(cells.harness),
    routeKey: text(cells.route),
    outcome: text(cells.outcome),
    accepted: cells.accepted === true,
    count: count(cells.records),
  }))
}
