import * as reactions from '../reactions/index.js'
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
  const targets = await repository.statusUpdateReactionTargets(tenantId, {
    subjectType,
    subjectId,
  })
  await repository.deleteSubjectRows(tenantId, subjectType, subjectId)
  await reactions.removeForSubjects(tenantId, 'status_update', targets.updateIds)
  await reactions.removeForSubjects(
    tenantId,
    'status_update_comment',
    targets.commentIds
  )
}

/**
 * Latest published Update health per subject (see the repository function);
 * a subject with no published Update is absent.
 */
export function latestPublishedHealthMany(
  tenantId: string,
  subjectType: CoordinationSubjectType,
  subjectIds: readonly string[]
): Promise<Map<string, string>> {
  return repository.latestPublishedHealthMany(tenantId, subjectType, subjectIds)
}
