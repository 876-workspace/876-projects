import type { Request, Response } from 'express'
import {
  glossaryStatusSchema,
  glossaryTermInputSchema,
  glossaryTermPatchSchema,
  knowledgeSourceInputSchema,
  knowledgeSourceKindSchema,
  knowledgeSourceRebindSchema,
  knowledgeSourceStateSchema,
  knowledgeSyncInputSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

import { sendProjectsResult } from '../../http/result.js'
import {
  ATTESTED_DOCS_USER_ID,
  EDITABLE_DOCS_PROJECT_IDS,
  READABLE_DOCS_PROJECT_IDS,
} from '../docs/docs-team-authorization.js'
import { actorFromRequest } from '../software/knowledge.actor.js'
import * as service from './glossary.service.js'
import * as syncService from './glossary.sync.js'

function glossaryActor(req: Request, res: Response) {
  const locals = res.locals as Record<string, unknown>
  const readable = locals[READABLE_DOCS_PROJECT_IDS]
  const editable = locals[EDITABLE_DOCS_PROJECT_IDS]
  const attested = locals[ATTESTED_DOCS_USER_ID]
  return actorFromRequest(
    req,
    res,
    readable instanceof Set ? (readable as ReadonlySet<string>) : null,
    editable instanceof Set ? (editable as ReadonlySet<string>) : null,
    typeof attested === 'string' ? attested : null
  )
}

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
    await service.listTerms(glossaryActor(req, res), params.organizationId, {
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
      glossaryActor(req, res),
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
      glossaryActor(req, res),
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
      glossaryActor(req, res),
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
    await service.listSources(glossaryActor(req, res), params.organizationId, {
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
      glossaryActor(req, res),
      params.organizationId,
      knowledgeSourceInputSchema.parse(req.body)
    )
  )
}

export async function getSource(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getSource(
      glossaryActor(req, res),
      params.organizationId,
      params.id
    )
  )
}

export async function syncSources(req: Request, res: Response) {
  const params = organization.parse(req.params)
  return sendProjectsResult(
    res,
    await syncService.syncKnowledgeSources(
      glossaryActor(req, res),
      params.organizationId,
      knowledgeSyncInputSchema.parse(req.body)
    )
  )
}

export async function rebindSource(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await syncService.rebindSource(
      glossaryActor(req, res),
      params.organizationId,
      params.id,
      knowledgeSourceRebindSchema.parse(req.body)
    )
  )
}
