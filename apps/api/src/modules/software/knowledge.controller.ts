import type { Request, Response } from 'express'
import {
  softwareExampleInputSchema,
  softwareExamplePatchSchema,
  lifecycleDefinitionInputSchema,
  softwareSettingInputSchema,
  softwareStatementInputSchema,
  softwareStatementPatchSchema,
  statementIntentSchema,
  statementKindSchema,
  statementObservedSchema,
  walkthroughInputSchema,
  walkthroughPatchSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

import { sendProjectsResult } from '../../http/result.js'
import { READABLE_DOCS_PROJECT_IDS } from '../docs/docs-team-authorization.js'
import { actorFromRequest } from './knowledge.actor.js'
import * as parts from './knowledge.parts.js'
import * as statements from './knowledge.statements.js'
import { entityUnderstanding } from './knowledge.understanding.js'
import * as walkthroughs from './knowledge.walkthroughs.js'

const project = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})
const withId = project.extend({ id: z.string().trim().min(1) })
const withEntity = project.extend({ entityRef: z.string().trim().min(1) })
const page = {
  limit: z.coerce.number().int().min(1).max(50).optional(),
  starting_after: z.string().trim().min(1).optional(),
}
const statementQuery = z.strictObject({
  entity: z.string().trim().min(1).optional(),
  kind: statementKindSchema.optional(),
  intent: statementIntentSchema.optional(),
  observed: statementObservedSchema.optional(),
  q: z.string().trim().min(1).max(160).optional(),
  ...page,
})
const exampleQuery = z.strictObject({
  entity: z.string().trim().min(1).optional(),
  statement: z.string().trim().min(1).optional(),
  ...page,
})
const pageQuery = z.strictObject(page)
const walkthroughQuery = z.strictObject({
  entity: z.string().trim().min(1).optional(),
  ...page,
})

export async function listStatements(req: Request, res: Response) {
  const params = project.parse(req.params)
  const query = statementQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await statements.listStatements(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      { ...query, after: query.starting_after }
    )
  )
}

export async function createStatement(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await statements.createStatement(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      softwareStatementInputSchema.parse(req.body)
    ),
    201
  )
}

export async function getStatement(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await statements.getStatement(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function updateStatement(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await statements.updateStatement(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id,
      softwareStatementPatchSchema.parse(req.body)
    )
  )
}

export async function statementHistory(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await statements.statementHistory(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function listExamples(req: Request, res: Response) {
  const params = project.parse(req.params)
  const query = exampleQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await parts.listExamples(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      { ...query, after: query.starting_after }
    )
  )
}

export async function createExample(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.createExample(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      softwareExampleInputSchema.parse(req.body)
    ),
    201
  )
}

export async function getExample(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.getExample(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function updateExample(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.updateExample(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id,
      softwareExamplePatchSchema.parse(req.body)
    )
  )
}

export async function listSettings(req: Request, res: Response) {
  const params = project.parse(req.params)
  const query = pageQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await parts.listSettings(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      { limit: query.limit, after: query.starting_after }
    )
  )
}

export async function upsertSetting(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.upsertSetting(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      softwareSettingInputSchema.parse(req.body)
    )
  )
}

export async function getSetting(req: Request, res: Response) {
  const params = withEntity.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.getSetting(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.entityRef
    )
  )
}

export async function listLifecycles(req: Request, res: Response) {
  const params = project.parse(req.params)
  const query = pageQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await parts.listLifecycles(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      { limit: query.limit, after: query.starting_after }
    )
  )
}

export async function replaceLifecycle(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.replaceLifecycle(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      lifecycleDefinitionInputSchema.parse(req.body)
    )
  )
}

export async function getLifecycle(req: Request, res: Response) {
  const params = withEntity.parse(req.params)
  return sendProjectsResult(
    res,
    await parts.getLifecycle(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.entityRef
    )
  )
}

export async function listWalkthroughs(req: Request, res: Response) {
  const params = project.parse(req.params)
  const query = walkthroughQuery.parse(req.query)
  return sendProjectsResult(
    res,
    await walkthroughs.listWalkthroughs(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      { entity: query.entity, limit: query.limit, after: query.starting_after }
    )
  )
}

export async function createWalkthrough(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await walkthroughs.createWalkthrough(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      walkthroughInputSchema.parse(req.body)
    ),
    201
  )
}

export async function getWalkthrough(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await walkthroughs.getWalkthrough(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function updateWalkthrough(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await walkthroughs.updateWalkthrough(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id,
      walkthroughPatchSchema.parse(req.body)
    )
  )
}

export async function deleteWalkthrough(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await walkthroughs.deleteWalkthrough(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function understanding(req: Request, res: Response) {
  const params = withEntity.parse(req.params)
  const readable = (res.locals as Record<string, unknown>)[
    READABLE_DOCS_PROJECT_IDS
  ]
  return sendProjectsResult(
    res,
    await entityUnderstanding(
      actorFromRequest(
        req,
        res,
        readable instanceof Set ? (readable as ReadonlySet<string>) : null
      ),
      params.organizationId,
      params.projectId,
      params.entityRef
    )
  )
}
