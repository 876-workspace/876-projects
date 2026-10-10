import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './captures.controller.js'
import { z } from 'zod'
import { sendProjectsResult } from '../../http/result.js'
import { captureParamsSchema } from './captures.schemas.js'
import { plans } from '../wiki/index.js'
export function createCapturesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post('/:captureId/plan', requireInternalKey, async (req, res) => {
    const p = captureParamsSchema.parse(req.params)
    const body = z
      .strictObject({
        projectId: z.string().min(1),
        authorUserId: z.string().min(1).optional(),
        authorExecutionId: z.string().min(1).optional(),
      })
      .parse(req.body)
    return sendProjectsResult(
      res,
      await plans.create(
        p.organizationId,
        body.projectId,
        {
          title: 'Capture',
          body: 'Capture',
          authorUserId: body.authorUserId,
          authorExecutionId: body.authorExecutionId,
        },
        p.captureId
      ),
      201
    )
  })
  router.get('/', requireInternalKey, controller.list)
  router.post('/', requireInternalKey, controller.create)
  router.patch('/:captureId', requireInternalKey, controller.update)
  router.post('/:captureId/promote', requireInternalKey, controller.promote)
  router.post('/:captureId/discard', requireInternalKey, controller.discard)
  router.delete('/:captureId', requireInternalKey, controller.remove)
  return router
}
