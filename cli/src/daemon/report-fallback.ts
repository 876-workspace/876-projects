import type { ExecutionReport } from '@876/projects'
import type { DaemonApi } from './api.js'
import type { Outbox } from './outbox.js'
import {
  readWorkerFileReport,
  workerFileReport,
  type ReportFileState,
} from './worker-file-report.js'

/** What a worker left for the one that replaces it. */
export type LeftReport = 'worker' | 'recovery' | null

/** How long the end of a worker waits for its report, or for an answer about it. */
export const REPORT_WAIT_MS = 30_000
export const REPORT_POLL_MS = 5000

/** `unreadable` is no answer: the worker may have filed its report. */
export type WorkerReportRead =
  | { state: 'filed'; report: ExecutionReport }
  | { state: 'none' }
  | { state: 'unreadable' }

export async function readWorkerReport(
  api: Pick<DaemonApi, 'reports'> | null,
  executionId: string
): Promise<WorkerReportRead> {
  const reports = (await api?.reports(executionId).catch(() => null)) ?? null
  if (!reports) return { state: 'unreadable' }
  const report = reports.find(
    (report) =>
      report.kind !== 'recovery' &&
      (report.status === 'final' || report.status === 'partial')
  )
  return report ? { state: 'filed', report } : { state: 'none' }
}

/** Files what the worker wrote to its report file. */
export async function submitWorkerFileReport(input: {
  outbox: Pick<Outbox, 'enqueue'>
  executionId: string
  cwd: string
  reportPath: string | null | undefined
  before: ReportFileState | null | undefined
  /** The worker may have filed a report that could not be read. */
  reportsUnknown: boolean
}): Promise<ReturnType<typeof workerFileReport> | null> {
  const markdown = await readWorkerFileReport(input)
  if (!markdown) return null
  const report = workerFileReport(input.executionId, markdown, input)
  await input.outbox.enqueue(`report:${report.sourceRef}`, input.executionId, {
    kind: 'report',
    body: report,
  })
  return report
}
