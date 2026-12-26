import type { UsageRecordRow } from './delivery.usage-money.js'

/**
 * A self-report describes the same session as the tool's own records; when an
 * execution has any other source, its self-report is left out so the tokens are
 * not counted twice.
 */
export function selectObservations<
  T extends Pick<UsageRecordRow, 'source' | 'executionId'>,
>(rows: T[]): T[] {
  const withDirectSource = new Set(
    rows.filter((row) => row.source !== 'self-report').map((r) => r.executionId)
  )
  return rows.filter(
    (row) =>
      row.source !== 'self-report' || !withDirectSource.has(row.executionId)
  )
}
