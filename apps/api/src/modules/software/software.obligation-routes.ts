import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/index.js'
import {
  requireInternalKey,
  requireInternalKeyOrCron,
} from '../../http/internal-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import * as tenants from '../tenants/index.js'
import { requireProjectAccessVia } from './project-access.js'
import {
  drainObligations,
  listObligations,
} from './software.obligation-service.js'

export function createReconciliationRouter() {
  const router = Router()
  router.get(
    '/internal/reconciliation/drain',
    requireInternalKeyOrCron,
    async (_req, res) => sendProjectsResult(res, await drainObligations())
  )
  router.get(
    '/v1/organizations/:organizationId/delivery/runs/:runId/reconciliation-obligations',
    requireInternalKey,
    requireProjectAccessVia(async (req, organizationId) => {
      const tenant = await tenants.resolveTenant(organizationId)
      if (!tenant) return null
      const runId = String(req.params.runId ?? '')
      const run = await prisma.run.findFirst({
        where: { tenantId: tenant.id, id: runId },
        select: { projectId: true },
      })
      return run?.projectId ?? null
    }, 'read'),
    async (req, res) => {
      const params = z
        .object({ organizationId: z.string(), runId: z.string() })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await listObligations(params.organizationId, params.runId)
      )
    }
  )
  return router
}
