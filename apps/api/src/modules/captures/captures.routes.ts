import { Router, type Request, type Response } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './captures.controller.js'
import { z } from 'zod'
import { sendProjectsResult } from '../../http/result.js'
import { captureParamsSchema } from './captures.schemas.js'
import { create as createPlan } from '../plans/index.js'
import {
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
export function createCapturesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/:captureId/plan',
    [requireInternalKey, requireModules('issues')],
    async (req: Request, res: Response) => {
      const p = captureParamsSchema.parse(req.params)
      const body = z
        .strictObject({
          projectId: z.string().min(1),
          authorUserId: z.string().min(1).optional(),
          authorExecutionId: z.string().min(1).optional(),
        })
        .parse(req.body)
      const actor = await resolveProjectActor(req, res)
      const checked = await resolveProjectScope(
        p.organizationId,
        body.projectId,
        actor,
        'write'
      )
      if (checked.error)
        return sendProjectsResult(res, { data: null, error: checked.error })
      return sendProjectsResult(
        res,
        await createPlan(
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
    }
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.list
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.create
  )
  router.patch(
    '/:captureId',
    [requireInternalKey, requireModules('issues')],
    controller.update
  )
  router.post(
    '/:captureId/promote',
    [requireInternalKey, requireModules('issues')],
    controller.promote
  )
  router.post(
    '/:captureId/discard',
    [requireInternalKey, requireModules('issues')],
    controller.discard
  )
  router.delete(
    '/:captureId',
    [requireInternalKey, requireModules('issues')],
    controller.remove
  )
  return router
}
