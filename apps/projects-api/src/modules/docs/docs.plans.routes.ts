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
  pageRefParamsSchema,
  summariesQuerySchema,
} from './docs.schemas.js'
import * as service from './docs.plans.service.js'
import * as lineage from './docs.lineage.service.js'
import * as pageService from './docs.service.js'

const pageParamsSchema = pageRefParamsSchema

const linksBodySchema = z.strictObject({
  associations: planLinksSchema,
  authorUserId: z.string().min(1).optional(),
  authorExecutionId: z.string().min(1).optional(),
})

export function createPlansRouter() {
  const router = Router({ mergeParams: true })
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
          parent_page_id: q.parentPageId,
          issue_id: q.issueId,
          run_id: q.runId,
        }),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/-/summaries`
      )
    }
  )
  router.post(
    '/:pageRef/supersede',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await lineage.supersede(
          p.organizationId,
          p.projectId,
          p.pageRef,
          req.body
        ),
        201
      )
    }
  )
  router.get(
    '/:pageRef/lineage',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await lineage.lineage(p.organizationId, p.projectId, p.pageRef),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/${p.pageRef}/lineage`
      )
    }
  )
  router.post(
    '/:pageRef/work',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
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
          p.pageRef,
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
    '/:pageRef',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.retrieve(p.organizationId, p.projectId, p.pageRef)
      )
    }
  )
  router.patch(
    '/:pageRef',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.update(
          p.organizationId,
          p.projectId,
          p.pageRef,
          planUpdateSchema.parse(req.body)
        )
      )
    }
  )
  router.put(
    '/:pageRef/links',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      const body = linksBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.linksUpdate(
          p.organizationId,
          p.projectId,
          p.pageRef,
          body.associations,
          body.authorUserId,
          body.authorExecutionId
        )
      )
    }
  )
  router.get(
    '/:pageRef/history',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
      const query = plansQuerySchema
        .pick({ limit: true, starting_after: true })
        .parse(req.query)
      return sendProjectsList(
        res,
        await service.history(p.organizationId, p.projectId, p.pageRef, query),
        req.originalUrl.split('?')[0]!
      )
    }
  )
  router.get(
    '/:pageRef/export',
    [requireInternalKey, requireModules('delivery')],
    async (req: Request, res: Response) => {
      const p = pageParamsSchema.parse(req.params)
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
        await service.exportPlan(
          p.organizationId,
          p.projectId,
          p.pageRef,
          query
        )
      )
    }
  )
  return router
}
