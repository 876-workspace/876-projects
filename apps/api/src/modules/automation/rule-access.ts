import type { Request, Response } from 'express'

import { getError, type ProjectsError } from '../../http/errors.js'
import {
  canReadSharedScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'

/**
 * Why a caller limited to some projects may not read a rule, or null when they
 * may. A rule of a project follows the project; a shared rule needs the shared
 * scope. A rule they may not read is not found.
 */
export async function ruleReadError(
  req: Request,
  res: Response,
  organizationId: string,
  tenantId: string,
  projectId: string | null
): Promise<ProjectsError | null> {
  const actor = await resolveProjectActor(req, res, tenantId)
  if (projectId) {
    const checked = await resolveProjectScope(
      organizationId,
      projectId,
      actor,
      'read',
      { notFoundCode: 'projects/automation-rule-not-found' }
    )
    return checked.error ?? null
  }
  return canReadSharedScope(actor)
    ? null
    : getError('projects/automation-rule-not-found')
}
