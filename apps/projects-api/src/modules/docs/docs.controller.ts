import {
  docsCheckUnitsInputSchema,
  docsWriteUnitsInputSchema,
} from '@876/projects/contracts'
import * as unitsService from './docs.units.js'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { docsAreaInputSchema } from '@876/projects/contracts'
import { docsCollectInputSchema } from '@876/projects/contracts'
import { collectReference, annotateError } from './docs.collectors.js'
import { readDocsArea } from './docs.area.js'
import { pendingObservation } from './docs.reflex.js'
import { prepareArea, publishArea } from './docs.area-publication.js'
import {
  docsAreaPrepareInputSchema,
  docsAreaBatchInputSchema,
} from '@876/projects/contracts'
import { errorAnnotationInputSchema } from '@876/projects/contracts'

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
import {
  docsProjectConfigInputSchema,
  docsPublishInputSchema,
} from '@876/projects/contracts'

export async function readContext(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = contextBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.readDocsContext(params.organizationId, params.projectId, body)
  )
}

export async function pending(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ runId: z.string().min(1) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await pendingObservation(
      params.organizationId,
      params.projectId,
      params.runId
    )
  )
}

export async function publish(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ revisionId: z.string().min(1) })
    .parse(req.params)
  const input = docsPublishInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await revisions.publishDraft(
      params.organizationId,
      params.projectId,
      params.revisionId,
      {
        mergeRevision: null,
        publicationBoundary: input.boundary,
        publicationRevision: input.revision,
        headRevision: input.revision,
        source: input.source,
        sourceId: input.sourceId,
      }
    )
  )
}

export async function areaContext(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await readDocsArea(
      params.organizationId,
      params.projectId,
      docsAreaInputSchema.parse(req.body)
    )
  )
}

export async function areaPrepare(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await prepareArea(
      params.organizationId,
      params.projectId,
      docsAreaPrepareInputSchema.parse(req.body)
    )
  )
}
export async function areaPublish(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await publishArea(
      params.organizationId,
      params.projectId,
      docsAreaBatchInputSchema.parse(req.body)
    )
  )
}

export async function collect(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await collectReference(
      params.organizationId,
      params.projectId,
      docsCollectInputSchema.parse(req.body)
    )
  )
}

export async function annotate(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ code: z.string().min(1).max(300) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await annotateError(
      params.organizationId,
      params.projectId,
      params.code,
      errorAnnotationInputSchema.parse(req.body)
    )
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

export async function checkUnits(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitsService.checkUnits(
      params.organizationId,
      params.projectId,
      docsCheckUnitsInputSchema.parse(req.body)
    )
  )
}

export async function writeUnits(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitsService.writeUnits(
      params.organizationId,
      params.projectId,
      docsWriteUnitsInputSchema.parse(req.body)
    )
  )
}
