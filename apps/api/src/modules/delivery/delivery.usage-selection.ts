import { LEGACY_KEY_PREFIX } from './delivery.usage-completeness.js'
import type { UsageRecordRow } from './delivery.usage-money.js'

/** A transcript covers the whole session, while telemetry starts at launch. */
export function selectObservations<
  T extends Pick<
    UsageRecordRow,
    'source' | 'executionId' | 'requestKey' | 'nativeSessionId'
  >,
>(rows: T[]): T[] {
  const withDirectSource = new Set<string>()
  const transcripts = new Map<string, Set<string>>()
  for (const row of rows) {
    if (row.source !== 'self-report') withDirectSource.add(row.executionId)
    if (
      row.source !== 'transcript' ||
      !row.nativeSessionId ||
      row.requestKey.startsWith(LEGACY_KEY_PREFIX)
    )
      continue
    const sessions = transcripts.get(row.executionId) ?? new Set<string>()
    sessions.add(row.nativeSessionId)
    transcripts.set(row.executionId, sessions)
  }

  return rows.filter((row) => {
    if (row.source === 'self-report' && withDirectSource.has(row.executionId))
      return false
    if (row.requestKey.startsWith(LEGACY_KEY_PREFIX)) {
      for (const session of transcripts.get(row.executionId) ?? []) {
        if (row.requestKey.includes(`:${session}:`)) return false
      }
    }
    return true
  })
}
