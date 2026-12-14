import type { Request, Response } from 'express'
import { updateCustomRecordDetailLayoutSchema } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  canWriteSharedScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { moduleParamsSchema } from './custom-modules.schemas.js'
import { serializeCustomModule } from './custom-modules.serializers.js'

export async function updateDetailLayout(req: Request, res: Response) {
  const { organizationId, moduleId } = moduleParamsSchema.parse(req.params)
  const viewer = getSessionPrincipal(res)
  if (
    !viewer ||
    viewer.organizationId !== organizationId ||
    !viewer.permissions.includes('settings.edit') ||
    isAgentRequest(req, res)
  )
    return sendProjectsError(res, 'projects/forbidden')
  const { expectedVersion, detailLayout } =
    updateCustomRecordDetailLayoutSchema.parse(req.body)
  const tenant = await tenants.resolveTenant(organizationId)
  const mod = tenant
    ? await prisma.customModule.findFirst({
        where: { tenantId: tenant.id, id: moduleId, deletedAt: null },
      })
    : null
  if (
    !tenant ||
    !mod ||
    (mod.restrictedToRoleKeys.length &&
      !mod.restrictedToRoleKeys.some((key) => viewer.permissions.includes(key)))
  )
    return sendProjectsError(res, 'projects/custom-module-not-found')
  const actor = await resolveProjectActor(req, res, tenant.id)
  if (actor.kind !== 'person' || actor.userId !== viewer.userId || actor.denied)
    return sendProjectsError(res, 'projects/forbidden')
  if (mod.projectId) {
    const project = await resolveProjectScope(
      organizationId,
      mod.projectId,
      actor,
      'write',
      {
        notFoundCode: 'projects/custom-module-not-found',
      }
    )
    if (project.error)
      return sendProjectsResult(res, { data: null, error: project.error })
  } else {
    const shared = await canWriteSharedScope(tenant.id, actor)
    if (!shared.ok)
      return sendProjectsResult(res, { data: null, error: shared.error })
  }
  if (detailLayout) {
    const keys = [
      ...detailLayout.pinned,
      ...detailLayout.hidden,
      ...detailLayout.groups.flatMap((group) => group.propertyKeys),
    ]
    if (keys.length) {
      const found = await prisma.customModuleField.count({
        where: { tenantId: tenant.id, moduleId, key: { in: keys } },
      })
      if (found !== keys.length)
        return sendProjectsError(
          res,
          'projects/record-detail-layout-invalid-property',
          { param: 'detailLayout' }
        )
    }
  }
  const [updated] = await prisma.customModule.updateManyAndReturn({
    where: {
      tenantId: tenant.id,
      id: moduleId,
      version: expectedVersion,
      deletedAt: null,
    },
    data: {
      recordDetailLayout: detailLayout ?? Prisma.DbNull,
      version: { increment: 1 },
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    },
  })
  if (!updated)
    return sendProjectsError(res, 'projects/record-detail-layout-conflict')
  return sendProjectsResult(res, {
    data: serializeCustomModule(updated),
    error: null,
  })
}
