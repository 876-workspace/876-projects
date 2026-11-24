import type { Request, Response } from 'express'
import {
  glossaryStatusSchema,
  glossaryTermInputSchema,
  glossaryTermPatchSchema,
  knowledgeSourceInputSchema,
  knowledgeSourceKindSchema,
  knowledgeSourceStateSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

import { sendProjectsResult } from '../../http/result.js'
import { actorFromRequest } from '../software/knowledge.actor.js'
import * as service from './glossary.service.js'

const organization = z.strictObject({ organizationId: z.string().trim().min(1) })
const withId = organization.extend({ id: z.string().trim().min(1) })
const page = {
  limit: z.coerce.number().int().min(1).max(50).optional(),
  starting_after: z.string().trim().min(1).optional(),
}
const termQuery = z.strictObject({
  project: z.string().trim().min(1).optional(),
  shared: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  status: glossaryStatusSchema.optional(),
  q: z.string().trim().min(1).max(160).optional(),
  ...page,
})
const sourceQuery = z.strictObject({
  kind: knowledgeSourceKindSchema.optional(),
  state: knowledgeSourceStateSchema.optional(),
  repository: z.string().trim().min(1).optional(),
  ...page,
})

export async function listTerms(req: Request, res: Response) {
  const params = organization.parse(req.params)
  const query = termQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await service.listTerms(actorFromRequest(req, res), params.organizationId, {
      ...query,
      after: query.starting_after,
    })
  )
}

export async function createTerm(req: Request, res: Response) {
  const params = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createTerm(
      actorFromRequest(req, res),
      params.organizationId,
      glossaryTermInputSchema.parse(req.body)
    ),
    201
  )
}

export async function getTerm(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getTerm(
      actorFromRequest(req, res),
      params.organizationId,
      params.id
    )
  )
}

export async function updateTerm(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateTerm(
      actorFromRequest(req, res),
      params.organizationId,
      params.id,
      glossaryTermPatchSchema.parse(req.body)
    )
  )
}

export async function listSources(req: Request, res: Response) {
  const params = organization.parse(req.params)
  const query = sourceQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await service.listSources(params.organizationId, {
      ...query,
      after: query.starting_after,
    })
  )
}

export async function upsertSource(req: Request, res: Response) {
  const params = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await service.upsertSource(
      actorFromRequest(req, res),
      params.organizationId,
      knowledgeSourceInputSchema.parse(req.body)
    )
  )
}

export async function getSource(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getSource(params.organizationId, params.id)
  )
}
