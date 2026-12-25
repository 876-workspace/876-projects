import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  workspaceIdentitySchema,
  workspaceUrlKeySchema,
} from '@876/projects/contracts'
import { isAgentRequest } from '../../http/person-attestation.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { resolveProjectActor } from '../software/project-access.js'
import { tenantParamsSchema } from './tenants.schemas.js'
import {
  putIdentity,
  readIdentity,
  resolveWorkspaceLink,
} from './workspace-identity.repository.js'

export function verifiedMember(
  req: Request,
  res: Response,
  organizationId: string
) {
  const member = getSessionPrincipal(res)
  return member?.organizationId === organizationId &&
    !isAgentRequest(req, res) &&
    member.permissions.length
    ? member
    : null
}

export async function read(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  if (!verifiedMember(req, res, organizationId))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(res, {
    data: { identity: await readIdentity(organizationId) },
    error: null,
  })
}

export async function write(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  const member = verifiedMember(req, res, organizationId)
  if (!member?.permissions.includes('settings.edit'))
    return sendProjectsError(res, 'projects/forbidden')
  const actor = await resolveProjectActor(req, res)
  if (
    actor.kind !== 'person' ||
    actor.userId !== member.userId ||
    actor.denied ||
    !actor.isAdmin
  )
    return sendProjectsError(res, 'projects/forbidden')
  const result = await putIdentity(
    organizationId,
    workspaceIdentitySchema.parse(req.body)
  )
  if (result.status === 'tenant-missing')
    return sendProjectsError(res, 'projects/tenant-not-found')
  if (result.status === 'key-unavailable')
    return sendProjectsError(res, 'projects/workspace-url-key-unavailable', {
      param: 'urlKey',
    })
  return sendProjectsResult(res, {
    data: { identity: result.identity },
    error: null,
  })
}

const linkParams = tenantParamsSchema.extend({ key: z.string().max(48) })

export async function resolveLink(req: Request, res: Response) {
  const { organizationId, key } = linkParams.parse(req.params)
  if (!verifiedMember(req, res, organizationId))
    return sendProjectsError(res, 'projects/forbidden')
  const validated = workspaceUrlKeySchema.safeParse(key)
  if (!validated.success) return sendProjectsError(res, 'projects/not-found')
  const canonicalKey = await resolveWorkspaceLink(
    organizationId,
    validated.data
  )
  if (!canonicalKey) return sendProjectsError(res, 'projects/not-found')
  return sendProjectsResult(res, { data: { canonicalKey }, error: null })
}
