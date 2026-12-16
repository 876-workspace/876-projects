import type { Request, Response } from 'express'
import {
  dependencyOrderPolicyPayloadSchema,
  dependencyOrderPolicySchema,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { verifiedAdmin } from './export-policy.js'
import { tenantParamsSchema } from './tenants.schemas.js'

/**
 * Whether starting or completing an Issue ahead of its predecessors only
 * warns (the default) or is refused for everyone in the organization.
 */
export async function retrieve(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  if (!(await verifiedAdmin(req, res, organizationId, true)))
    return sendProjectsError(res, 'projects/forbidden')
  const tenant = await prisma.tenant.findUnique({
    where: { organizationId },
    select: { dependencyOrderPolicy: true },
  })
  if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
  const policy = dependencyOrderPolicySchema.safeParse(
    tenant.dependencyOrderPolicy
  )
  if (!policy.success) return sendProjectsError(res, 'projects/invalid-request')
  return sendProjectsResult(res, { data: { policy: policy.data }, error: null })
}

export async function update(req: Request, res: Response) {
  const { organizationId } = tenantParamsSchema.parse(req.params)
  if (!(await verifiedAdmin(req, res, organizationId, true)))
    return sendProjectsError(res, 'projects/forbidden')
  const { policy } = dependencyOrderPolicyPayloadSchema.parse(req.body)
  const result = await prisma.tenant.updateMany({
    where: { organizationId },
    data: { dependencyOrderPolicy: policy },
  })
  if (!result.count) return sendProjectsError(res, 'projects/tenant-not-found')
  return sendProjectsResult(res, { data: { policy }, error: null })
}
