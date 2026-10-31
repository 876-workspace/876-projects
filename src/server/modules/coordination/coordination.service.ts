import * as repository from './coordination.repository.js'
import type { CoordinationSubjectType } from './coordination.subject.js'

export type ServiceResult<T> =
  | { data: T; error: null }
  | { data: null; error: import('../../http/errors.js').ProjectsError }

/**
 * Removes every row owned by a deleted subject: Updates (and their comments),
 * Resource pins, and Saved views scoped to it. Called by the subject's delete
 * service.
 */
export async function removeSubjectRows(
  tenantId: string,
  subjectType: CoordinationSubjectType,
  subjectId: string
): Promise<void> {
  await repository.deleteSubjectRows(tenantId, subjectType, subjectId)
}
