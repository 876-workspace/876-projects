import type { StatusUpdateProgress } from '@876/projects/contracts'

import * as projects from '../projects/index.js'
import type { CoordinationSubject } from './coordination.subject.js'

export type StatusProgressSnapshot = StatusUpdateProgress

/** The immutable progress snapshot stored on an Update when it is published. */
export async function captureProgressSnapshot(
  tenantId: string,
  subject: CoordinationSubject
): Promise<StatusProgressSnapshot | null> {
  return projects.getProjectProgress(tenantId, subject.projectId, {
    verifiedOwned: true,
  })
}
