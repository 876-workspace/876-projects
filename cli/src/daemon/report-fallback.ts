import type { ExecutionReport } from '@876/projects'
import type { DaemonApi } from './api.js'
import type { Outbox } from './outbox.js'
import {
  readWorkerFileReport,
  workerFileReport,
} from './worker-file-report.js'

export function workerReport(
  reports: ExecutionReport[] | null
): ExecutionReport | null {
  return (
    reports?.find(
      (report) =>
        report.kind !== 'recovery' &&
        (report.status === 'final' || report.status === 'partial')
    ) ?? null
  )
}

export async function submitWorkerFileReport(input: {
  api: Pick<DaemonApi, 'reports'>
  outbox: Pick<Outbox, 'enqueue'>
  executionId: string
  cwd: string
  reportPath: string | null | undefined
  startedAt: number | null
}): Promise<ReturnType<typeof workerFileReport> | null> {
  const existing = workerReport(await input.api.reports(input.executionId))
  if (existing) return null
  return submitWorkerFileOnly(input)
}

export async function submitWorkerFileOnly(input: {
  outbox: Pick<Outbox, 'enqueue'>
  executionId: string
  cwd: string
  reportPath: string | null | undefined
  startedAt: number | null
}): Promise<ReturnType<typeof workerFileReport> | null> {
  const markdown = await readWorkerFileReport({
    cwd: input.cwd,
    reportPath: input.reportPath,
    startedAt: input.startedAt,
  })
  if (!markdown) return null
  const report = workerFileReport(input.executionId, markdown)
  await input.outbox.enqueue(`report:${report.sourceRef}`, input.executionId, {
    kind: 'report',
    body: report,
  })
  return report
}
