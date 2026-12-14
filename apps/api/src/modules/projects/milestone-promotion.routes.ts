import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { promotionPlanInputSchema } from '@876/projects/contracts'
import { requestModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
} from '../../http/session-auth.js'
import { resolveProjectActor } from '../software/project-access.js'
import { resolveTenant } from '../tenants/index.js'
import {
  applyMilestonePromotion,
  previewMilestonePromotion,
  readMilestoneOrigin,
  readMilestonePromotion,
  retryMilestonePromotionMoves,
} from './milestone-promotion.service.js'

const ref = z.string().trim().min(1).max(128)
async function viewer(req: Request, res: Response, mutation = false) {
  const organizationId = ref.parse(req.params.organizationId)
  const session = getSessionPrincipal(res)
  if (
    !session ||
    session.organizationId !== organizationId ||
    !session.permissions.includes('projects.view') ||
    (mutation &&
      (!session.permissions.includes('projects.edit') ||
        !session.permissions.includes('projects.create')))
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const [tenant, actor] = await Promise.all([
    resolveTenant(organizationId),
    resolveProjectActor(req, res),
  ])
  if (
    !tenant ||
    actor.denied ||
    actor.kind !== 'person' ||
    actor.userId !== session.userId
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  res.setHeader('Cache-Control', 'private, no-store')
  const modules =
    mutation && session.permissions.includes('issues.edit')
      ? await requestModules(req)
      : null
  return {
    tenantId: tenant.id,
    organizationId,
    actor,
    userId: session.userId,
    membershipId: session.membershipId,
    canMoveIssues: modules?.includes('issues') === true,
  }
}

export function createMilestonePromotionRouter() {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'goals',
      permission: 'projects.view',
    })
  )
  router.get('/origin/:projectId', async (req, res) => {
    const access = await viewer(req, res)
    if (!access) return
    const data = await readMilestoneOrigin(
      access,
      ref.parse(req.params.projectId)
    )
    return sendProjectsResult(res, { data: { receipt: data }, error: null })
  })
  router.get('/:goalId/receipt', async (req, res) => {
    const access = await viewer(req, res)
    if (!access) return
    const data = await readMilestonePromotion(
      access,
      ref.parse(req.params.goalId)
    )
    return sendProjectsResult(res, { data: { receipt: data }, error: null })
  })
  router.get('/:goalId', async (req, res) => {
    const access = await viewer(req, res, true)
    if (!access) return
    return sendProjectsResult(
      res,
      await previewMilestonePromotion(access, ref.parse(req.params.goalId))
    )
  })
  router.post('/:goalId', async (req, res) => {
    const access = await viewer(req, res, true)
    if (!access) return
    return sendProjectsResult(
      res,
      await applyMilestonePromotion(
        access,
        ref.parse(req.params.goalId),
        promotionPlanInputSchema.parse(req.body)
      )
    )
  })
  router.patch('/:goalId', async (req, res) => {
    const access = await viewer(req, res, true)
    if (!access) return
    return sendProjectsResult(
      res,
      await retryMilestonePromotionMoves(access, ref.parse(req.params.goalId))
    )
  })
  return router
}
