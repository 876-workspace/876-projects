import { Router } from 'express'
import { z } from 'zod'
import {
  planCreateSchema,
  planUpdateSchema,
  plansQuerySchema,
  planLinksSchema,
  planWorkSchema,
} from '@876/projects/contracts'
import { requireInternalKey } from '../../http/internal-auth.js'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { projectParamsSchema, pageParamsSchema } from './wiki.schemas.js'
import * as service from './wiki.plans.service.js'

const linksBodySchema = z
  .strictObject({
    associations: planLinksSchema,
    authorUserId: z.string().min(1).optional(),
    authorExecutionId: z.string().min(1).optional(),
  })
  .refine((body) => !(body.authorUserId && body.authorExecutionId), {
    message: 'Choose one author.',
  })

export function createPlansRouter() {
  const router = Router({ mergeParams: true })
  router.post('/:pageRef/work', requireInternalKey, async (req, res) => {
    const p = pageParamsSchema.parse(req.params)
    const body = z
      .strictObject({ input: planWorkSchema, authorUserId: z.string().min(1) })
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
  })
  router.get('/', requireInternalKey, async (req, res) => {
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
  })
  router.post('/', requireInternalKey, async (req, res) => {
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
  })
  router.get('/:pageRef', requireInternalKey, async (req, res) => {
    const p = pageParamsSchema.parse(req.params)
    return sendProjectsResult(
      res,
      await service.retrieve(p.organizationId, p.projectId, p.pageRef)
    )
  })
  router.patch('/:pageRef', requireInternalKey, async (req, res) => {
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
  })
  router.put('/:pageRef/links', requireInternalKey, async (req, res) => {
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
  })
  router.get('/:pageRef/history', requireInternalKey, async (req, res) => {
    const p = pageParamsSchema.parse(req.params)
    const query = plansQuerySchema
      .pick({ limit: true, starting_after: true })
      .parse(req.query)
    return sendProjectsList(
      res,
      await service.history(p.organizationId, p.projectId, p.pageRef, query),
      req.originalUrl.split('?')[0]!
    )
  })
  router.get('/:pageRef/export', requireInternalKey, async (req, res) => {
    const p = pageParamsSchema.parse(req.params)
    const plan = await service.retrieve(
      p.organizationId,
      p.projectId,
      p.pageRef
    )
    if (plan.error) return sendProjectsResult(res, plan)
    return sendProjectsResult(res, {
      data: {
        object: 'projects.plan-export',
        format: 'markdown',
        title: plan.data.title,
        body: plan.data.page.body,
        webUrl: plan.data.webUrl,
      },
      error: null,
    })
  })
  return router
}
