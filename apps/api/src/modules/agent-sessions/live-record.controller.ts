import type { Request, Response } from 'express'
import { parseRequestInput, sendProjectsResult } from '../../http/result.js'
import { getActorUserId } from '../../http/session-auth.js'
import {
  getRequestProjectAccessScope,
  isEffectiveAdmin,
  resolveProjectActor,
} from '../software/project-access.js'
import {
  agentParamsSchema,
  listAgentsSchema,
  listChangesSchema,
  listOrchestratorsSchema,
  listTodosSchema,
  orchestratorParamsSchema,
  organizationParamsSchema,
  retrieveRecordSchema,
} from './live-record.schemas.js'
import * as service from './live-record.service.js'

/** Who reads, as the live view of agent-session.controller.ts has it. */
async function viewerOf(req: Request, res: Response): Promise<service.Viewer> {
  const scope = getRequestProjectAccessScope(res)
  return {
    userId: getActorUserId(req, res),
    admin: isEffectiveAdmin(await resolveProjectActor(req, res)),
    readable: scope && !scope.unrestricted ? scope.readableIds : undefined,
  }
}

const params = <T>(
  schema: Parameters<typeof parseRequestInput<T>>[0],
  req: Request
) => parseRequestInput(schema, req.params, { rootParam: 'params' })
const queryOf = <T>(
  schema: Parameters<typeof parseRequestInput<T>>[0],
  req: Request
) => parseRequestInput(schema, req.query, { rootParam: 'query' })

export async function listOrchestrators(req: Request, res: Response) {
  const path = params(organizationParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(listOrchestratorsSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.listOrchestrators(
      path.data.organizationId,
      await viewerOf(req, res),
      query.data
    )
  )
}

export async function listChanges(req: Request, res: Response) {
  const path = params(organizationParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(listChangesSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.listChanges(
      path.data.organizationId,
      await viewerOf(req, res),
      query.data
    )
  )
}

export async function retrieveOrchestrator(req: Request, res: Response) {
  const path = params(orchestratorParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(retrieveRecordSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.retrieveOrchestrator(
      path.data.organizationId,
      path.data.orchestratorId,
      await viewerOf(req, res),
      query.data
    )
  )
}

export async function listAgents(req: Request, res: Response) {
  const path = params(orchestratorParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(listAgentsSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.listAgents(
      path.data.organizationId,
      path.data.orchestratorId,
      await viewerOf(req, res),
      query.data
    )
  )
}

export async function retrieveAgent(req: Request, res: Response) {
  const path = params(agentParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(retrieveRecordSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.retrieveAgent(
      path.data.organizationId,
      path.data.agentId,
      await viewerOf(req, res),
      query.data
    )
  )
}

export async function listTodos(req: Request, res: Response) {
  const path = params(agentParamsSchema, req)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = queryOf(listTodosSchema, req)
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsResult(
    res,
    await service.listTodos(
      path.data.organizationId,
      path.data.agentId,
      await viewerOf(req, res),
      query.data
    )
  )
}
