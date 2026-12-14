import type { Request, Response } from 'express'
import { publicSharingPolicySchema } from '@876/projects/contracts'
import { isAgentRequest } from '../../http/person-attestation.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { resolveProjectActor } from '../software/project-access.js'
import { tenantParamsSchema } from './tenants.schemas.js'
import { retrievePolicy, setPolicy } from './public-sharing.service.js'

async function adminOrganization(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  const member = getSessionPrincipal(res)
  if (
    !member ||
    member.organizationId !== organizationId ||
    !member.permissions.includes('settings.edit') ||
    isAgentRequest(req, res)
  )
    return null
  const actor = await resolveProjectActor(req, res)
  return actor.kind === 'person' &&
    actor.userId === member.userId &&
    actor.isAdmin &&
    !actor.denied
    ? organizationId
    : null
}

export async function read(req: Request, res: Response) {
  const organizationId = await adminOrganization(req, res)
  if (!organizationId) return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(res, await retrievePolicy(organizationId))
}

export async function update(req: Request, res: Response) {
  const organizationId = await adminOrganization(req, res)
  if (!organizationId) return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await setPolicy(organizationId, publicSharingPolicySchema.parse(req.body))
  )
}
