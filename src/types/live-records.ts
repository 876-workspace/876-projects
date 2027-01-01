import type {
  LiveAgent,
  LiveCursorList,
  LiveOrchestrator,
  LiveScope,
} from '@876/projects/contracts'

export interface LiveRecordsOptions<T extends LiveOrchestrator | LiveAgent> {
  scope?: LiveScope
  /** What the server read, or null when it read nothing. Read once. */
  initial: LiveCursorList<T> | null
  enabled: boolean
  /**
   * `expand[]` of the reads of the whole list, such as `data.goal`. A stable
   * array. `changes` cannot expand, so the list is read again for a new Goal.
   */
  expand?: readonly string[]
}

export interface LiveRecords<T extends LiveOrchestrator | LiveAgent> {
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
