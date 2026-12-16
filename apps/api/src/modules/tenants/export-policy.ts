import type { Request, Response } from 'express'
import {
  workspaceExportPolicySchema,
  workspaceExportPolicyPayloadSchema,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { resolveProjectActor } from '../software/project-access.js'
import { tenantParamsSchema } from './tenants.schemas.js'

export async function verifiedAdmin(
  req: Request,
  res: Response,
  organizationId: string,
  requireEdit = false
) {
  const person = getSessionPrincipal(res)
  if (
    !person ||
    person.organizationId !== organizationId ||
    isAgentRequest(req, res) ||
    (requireEdit && !person.permissions.includes('settings.edit'))
  )
    return false
  const actor = await resolveProjectActor(req, res)
  return (
    actor.kind === 'person' &&
    actor.userId === person.userId &&
    actor.isAdmin === true &&
    !actor.denied
  )
}

async function readPolicy(organizationId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { organizationId },
    select: { exportPolicy: true },
  })
  return {
    tenant,
    policy: workspaceExportPolicySchema.safeParse(tenant?.exportPolicy),
  }
}

/**
 * Additional policy ceiling after authentication, never a permission grant.
 * Integration clients, agents and bare service headers cannot act as an admin.
 */
export async function requireWorkspaceExport(
  req: Request,
  res: Response,
  organizationId: string,
  integration = false
) {
  const { tenant, policy } = await readPolicy(organizationId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  if (
    policy.success &&
    (policy.data === 'existing-access' ||
      (policy.data === 'admins-only' &&
        !integration &&
        (await verifiedAdmin(req, res, organizationId))))
  )
    return true
  sendProjectsError(res, 'projects/export-policy-blocked')
  return false
}

export async function canExport(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  const person = getSessionPrincipal(res)
  if (
    !person ||
    person.organizationId !== organizationId ||
    isAgentRequest(req, res)
  )
    return sendProjectsError(res, 'projects/forbidden')
  if (!(await requireWorkspaceExport(req, res, organizationId))) return
  return sendProjectsResult(res, { data: { allowed: true }, error: null })
}

export async function retrieve(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  if (!(await verifiedAdmin(req, res, organizationId, true)))
    return sendProjectsError(res, 'projects/forbidden')
  const { tenant, policy } = await readPolicy(organizationId)
  if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
  if (!policy.success) return sendProjectsError(res, 'projects/invalid-request')
  return sendProjectsResult(res, { data: { policy: policy.data }, error: null })
}

export async function update(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  if (!(await verifiedAdmin(req, res, organizationId, true)))
    return sendProjectsError(res, 'projects/forbidden')
  const { policy } = workspaceExportPolicyPayloadSchema.parse(req.body)
  const result = await prisma.tenant.updateMany({
    where: { organizationId },
    data: { exportPolicy: policy },
  })
  if (!result.count) return sendProjectsError(res, 'projects/tenant-not-found')
  return sendProjectsResult(res, { data: { policy }, error: null })
}
