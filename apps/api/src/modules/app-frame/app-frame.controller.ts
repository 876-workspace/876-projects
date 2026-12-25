import type { Request, Response } from 'express'
import { organizationModules } from '../../http/module-access.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  getAccessibleProjectScope,
  isPlainService,
  resolveProjectActor,
} from '../software/project-access.js'
import { resolveTenant, verifiedMember } from '../tenants/index.js'
import {
  appFrameParamsSchema,
  appFrameQuerySchema,
} from './app-frame.schemas.js'
import { retrieveAppFrame } from './app-frame.service.js'

export async function retrieve(req: Request, res: Response) {
  const { organizationId } = appFrameParamsSchema.parse(req.params)
  const { userId } = appFrameQuerySchema.parse(req.query)
  const session = getSessionPrincipal(res)
  // A verified person reads only their own notifications and preferences.
  if (session && session.userId !== userId)
    return sendProjectsError(res, 'projects/forbidden')
  const tenant = await resolveTenant(organizationId)
  if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')

  const frame = await retrieveAppFrame({
    organizationId,
    tenantId: tenant.id,
    userId,
    sessionUserId: session?.userId,
    actorMembershipId: req.header('x-actor-membership-id'),
    isVerifiedMember: Boolean(verifiedMember(req, res, organizationId)),
    modules: () => organizationModules(organizationId),
    projectScope: async () => {
      const actor = await resolveProjectActor(req, res)
      return isPlainService(actor)
        ? null
        : getAccessibleProjectScope(tenant.id, actor)
    },
    preferenceActor: {
      userId: session?.userId ?? req.header('x-actor-user-id')?.trim() ?? null,
      permissions: (req.header('x-actor-permissions') ?? '')
        .split(',')
        .map((permission) => permission.trim())
        .filter(Boolean),
      appId: isAgentRequest(req, res) ? null : 'service',
    },
  })
  return sendProjectsResult(res, { data: frame, error: null })
}
