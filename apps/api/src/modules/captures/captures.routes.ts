import { Router, type Request, type Response } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { captureList } from './capture-list.js'
import * as controller from './captures.controller.js'
import { z } from 'zod'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { captureParamsSchema } from './captures.schemas.js'
import { create as createPlan } from '../plans/index.js'
import {
  attachOrganizationProjectScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
export function createCapturesRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()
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
      try {
        const actor = await resolveProjectActor(req, res)
        const checked = await resolveProjectScope(
          p.organizationId,
          body.projectId,
          actor,
          'write'
        )
        if (checked.error)
          return sendProjectsResult(res, { data: null, error: checked.error })
      } catch (error) {
        if (sendAccessFailure(res, error)) return
        throw error
      }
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
  routeResourceList(
    router,
    '/',
    [requireInternalKey, requireModules('issues'), orgScope],
    captureList,
    controller.list
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('issues'), orgScope],
    controller.create
  )
  router.patch(
    '/:captureId',
    [requireInternalKey, requireModules('issues'), orgScope],
    controller.update
  )
  router.post(
    '/:captureId/promote',
    [requireInternalKey, requireModules('issues'), orgScope],
    controller.promote
  )
  router.post(
    '/:captureId/discard',
    [requireInternalKey, requireModules('issues'), orgScope],
    controller.discard
  )
  router.delete(
    '/:captureId',
    [requireInternalKey, requireModules('issues'), orgScope],
    controller.remove
  )
  return router
}
