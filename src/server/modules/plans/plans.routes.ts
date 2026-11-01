import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  planCreateSchema,
  planUpdateSchema,
  plansQuerySchema,
  planLinksSchema,
  planWorkSchema,
} from '@876/projects/contracts'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import {
  projectParamsSchema,
  planIdParamsSchema,
  summariesQuerySchema,
} from './plans.schemas.js'
import * as service from './plans.service.js'
import * as lineage from './lineage.service.js'
import * as pageService from './plans.service.js'

const planParamsSchema = planIdParamsSchema

const linksBodySchema = z.strictObject({
  associations: planLinksSchema,
  authorUserId: z.string().min(1).optional(),
  authorExecutionId: z.string().min(1).optional(),
})

export function createPlansRouter() {
  const router = Router({ mergeParams: true })
  router.post(
    '/-/exhibits/describe',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      const { ids } = z
        .strictObject({ ids: z.array(z.string().min(1)).min(1).max(10) })
        .parse(req.body)
      return sendProjectsResult(
        res,
        await service.describeExhibits(p.organizationId, p.projectId, ids)
      )
    }
  )
  router.get(
    '/-/summaries',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      const q = summariesQuerySchema.parse(req.query)
      return sendProjectsList(
        res,
        await pageService.listPageSummaries(p.organizationId, p.projectId, {
          limit: q.limit ?? 25,
          starting_after: q.starting_after,
          issue_id: q.issueId,
          run_id: q.runId,
        }),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/-/summaries`
      )
    }
  )
  router.post(
    '/:planId/supersede',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await lineage.supersede(
          p.organizationId,
          p.projectId,
          p.planId,
          req.body
        ),
        201
      )
    }
  )
  router.get(
    '/:planId/lineage',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await lineage.lineage(p.organizationId, p.projectId, p.planId),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/${p.planId}/lineage`
      )
    }
  )
  router.post(
    '/:planId/work',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const body = z
        .strictObject({
          input: planWorkSchema,
          authorUserId: z.string().min(1),
        })
        .parse(req.body)
      return sendProjectsResult(
        res,
        await service.createWork(
          p.organizationId,
          p.projectId,
          p.planId,
          body.input,
          body.authorUserId
        ),
        201
      )
    }
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await service.list(
          p.organizationId,
          p.projectId,
          plansQuerySchema.parse(req.query)
        ),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans`
      )
    }
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.create(
          p.organizationId,
          p.projectId,
          planCreateSchema.parse(req.body)
        ),
        201
      )
    }
  )
  router.get(
    '/:planId',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.retrieve(p.organizationId, p.projectId, p.planId)
      )
    }
  )
  router.patch(
    '/:planId',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.update(
          p.organizationId,
          p.projectId,
          p.planId,
          planUpdateSchema.parse(req.body)
        )
      )
    }
  )
  router.put(
    '/:planId/links',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const body = linksBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.linksUpdate(
          p.organizationId,
          p.projectId,
          p.planId,
          body.associations,
          body.authorUserId,
          body.authorExecutionId
        )
      )
    }
  )
  router.get(
    '/:planId/history',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const query = plansQuerySchema
        .pick({ limit: true, starting_after: true })
        .parse(req.query)
      return sendProjectsList(
        res,
        await service.history(p.organizationId, p.projectId, p.planId, query),
        req.originalUrl.split('?')[0]!
      )
    }
  )
  router.get(
    '/:planId/export',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const query = z
        .strictObject({
          format: z
            .enum(['markdown', 'static-html', 'self-contained-html'])
            .optional(),
          revisionId: z.string().trim().min(1).optional(),
        })
        .parse(req.query)
      return sendProjectsResult(
        res,
        await service.exportPlan(p.organizationId, p.projectId, p.planId, query)
      )
    }
  )
  return router
}
