import type { StatusUpdateProgress } from '@876/projects/contracts'

import type { CoordinationSubject } from './coordination.subject.js'

/**
 * Single seam for the immutable progress snapshot stored on an Update. It
 * returns null until the Project progress service is wired in at merge.
 */
export async function captureProgressSnapshot(
  _subject: CoordinationSubject
): Promise<StatusProgressSnapshot | null> {
  return null
}

export type StatusProgressSnapshot = StatusUpdateProgress
