import type { Request, Response } from 'express'
import { z } from 'zod'
import { sendProjectsResult } from '../../http/result.js'
import * as service from './agent-session.service.js'
import {
  startSchema,
  updateSchema,
  endSchema,
  listSchema,
  paramsSchema,
} from './agent-session.schemas.js'
const organization = (req: Request) =>
  z.string().min(1).parse(req.params.organizationId)
export async function start(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.start(organization(req), startSchema.parse(req.body)),
    201
  )
}
export async function list(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.list(organization(req), listSchema.parse(req.query))
  )
}
export async function retrieve(req: Request, res: Response) {
  const p = paramsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieve(p.organizationId, p.sessionId)
  )
}
export async function orchestrationStatus(req: Request, res: Response) {
  const p = paramsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.orchestrationStatus(p.organizationId, p.sessionId)
  )
}
export async function update(req: Request, res: Response) {
  const p = paramsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.update(
      p.organizationId,
      p.sessionId,
      updateSchema.parse(req.body)
    )
  )
}
export async function end(req: Request, res: Response) {
  const p = paramsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.end(p.organizationId, p.sessionId, endSchema.parse(req.body))
  )
}
