import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import * as applyService from './docs.apply.js'
import * as coverageService from './docs.coverage.js'
import * as projectConfigService from './docs.project-config.js'
import * as service from './docs.context.js'
import * as mergeService from './docs.merge.js'
import * as reads from './docs.reads.js'
import * as revisions from './docs.revisions.js'
import {
  applyBodySchema,
  contextBodySchema,
  mergeBodySchema,
  pageKeyQuerySchema,
  pageRefParamsSchema,
  projectParamsSchema,
  reviewQuerySchema,
  revisionsQuerySchema,
  searchQuerySchema,
} from './docs.schemas.js'
import { docsProjectConfigInputSchema } from '@876/projects/contracts'

export async function readContext(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = contextBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.readDocsContext(params.organizationId, params.projectId, body)
  )
}

export async function apply(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = applyBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await applyService.applyDocsOperation(
      params.organizationId,
      params.projectId,
      body
    )
  )
}

export async function coverage(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await coverageService.getCoverage(params.organizationId, params.projectId)
  )
}

export async function getProjectConfig(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await projectConfigService.getProjectConfig(
      params.organizationId,
      params.projectId
    )
  )
}

export async function updateProjectConfig(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = docsProjectConfigInputSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await projectConfigService.updateProjectConfig(
      params.organizationId,
      params.projectId,
      body
    )
  )
}

export async function listNav(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reads.listNav(params.organizationId, params.projectId)
  )
}

export async function retrieveByKey(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = pageKeyQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.retrieveDetail(
      params.organizationId,
      params.projectId,
      query.key
    )
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await reads.retrieveDetail(
      params.organizationId,
      params.projectId,
      params.pageRef
    )
  )
}

export async function listRevisions(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  const query = revisionsQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.listRevisions(
      params.organizationId,
      params.projectId,
      params.pageRef,
      query.limit ?? 25
    )
  )
}

export async function reviewDraft(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  const query = reviewQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await revisions.getReviewDraft(
      params.organizationId,
      params.projectId,
      params.pageRef,
      query.runId
    )
  )
}

export async function merge(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = mergeBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await mergeService.reconcilePostMerge(
      params.organizationId,
      params.projectId,
      body
    )
  )
}

export async function search(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = searchQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.search(params.organizationId, params.projectId, query.q)
  )
}
