import type {
  LiveAgentRecord,
  LiveCursorList,
  LiveOrchestrator,
  LiveScope,
} from '@876/projects/contracts'

export interface LiveRecordsOptions<
  T extends LiveOrchestrator | LiveAgentRecord,
> {
  scope?: LiveScope
  /** What the server read, or null when it read nothing. Read once. */
  initial: LiveCursorList<T> | null
  enabled: boolean
}

export interface LiveRecords<T extends LiveOrchestrator | LiveAgentRecord> {
  records: T[]
  /**
   * The orchestrator of `records`, once a change has named it. Null before that
   * and in the list of orchestrators.
   */
  orchestrator: LiveOrchestrator | null
  /** Unix seconds, ticking. */
  now: number
  failed: boolean
  authRequired: boolean
  retry: () => void
}
